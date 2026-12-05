from __future__ import annotations

import math
import os
import subprocess
import tempfile
import threading
from dataclasses import dataclass
from fractions import Fraction
from pathlib import Path


@dataclass(frozen=True)
class ChunkSpec:
    start: int
    length: int
    drop_output_frames: int


@dataclass(frozen=True)
class ModeConfig:
    interpolate: bool
    upscale: bool


def mode_config(mode: str) -> ModeConfig:
    modes = {
        "interpolate_2x": ModeConfig(interpolate=True, upscale=False),
        "upscale_2x": ModeConfig(interpolate=False, upscale=True),
        "interpolate_upscale_2x": ModeConfig(interpolate=True, upscale=True),
    }
    try:
        return modes[mode]
    except KeyError as exc:
        raise ValueError(f"unsupported postprocess mode: {mode}") from exc


def validate_options(mode: str, chunk_frames: int, overlap_frames: int) -> ModeConfig:
    config = mode_config(mode)
    if chunk_frames < 2:
        raise ValueError("chunk_frames must be at least 2")
    if config.interpolate and overlap_frames < 1:
        raise ValueError("interpolation requires overlap_frames >= 1")
    if config.interpolate and overlap_frames >= chunk_frames:
        raise ValueError("overlap_frames must be smaller than chunk_frames")
    return config


def chunk_plan(total_frames: int, chunk_frames: int, overlap_frames: int) -> list[ChunkSpec]:
    if total_frames <= 0:
        raise ValueError("total_frames must be positive")
    if chunk_frames <= 0:
        raise ValueError("chunk_frames must be positive")
    if overlap_frames < 0:
        raise ValueError("overlap_frames cannot be negative")
    if overlap_frames >= chunk_frames:
        raise ValueError("overlap_frames must be smaller than chunk_frames")

    chunks: list[ChunkSpec] = []
    start = 0
    while start < total_frames:
        length = min(chunk_frames, total_frames - start)
        drop = 0 if not chunks else max(1, overlap_frames * 2 - 1)
        chunks.append(ChunkSpec(start=start, length=length, drop_output_frames=drop))
        if start + length >= total_frames:
            break
        start += length - overlap_frames
    return chunks


def output_dimensions(width: int, height: int, scale: float) -> tuple[int, int]:
    if width <= 0 or height <= 0:
        raise ValueError("source dimensions must be positive")
    if not math.isfinite(scale) or scale <= 1.0:
        raise ValueError("target_scale must be greater than 1")
    return (
        max(2, int(round(width * scale / 2.0)) * 2),
        max(2, int(round(height * scale / 2.0)) * 2),
    )


def _read_frames(iterator, count: int):
    import torch

    frames = []
    for _ in range(count):
        try:
            frame = next(iterator)
        except StopIteration:
            break
        array = frame.to_ndarray(format="rgb24")
        frames.append(torch.from_numpy(array).float().div_(255.0))
    if not frames:
        return None
    return torch.stack(frames, dim=0)


def _upscale_frames(images, model, target_width: int, target_height: int, batch_size: int = 4):
    import torch
    from comfy_extras.nodes_upscale_model import ImageUpscaleWithModel

    parts = []
    for start in range(0, images.shape[0], batch_size):
        part = images[start:start + batch_size]
        upscaled = ImageUpscaleWithModel().upscale(model, part)[0]
        if upscaled.shape[2] != target_width or upscaled.shape[1] != target_height:
            upscaled = torch.nn.functional.interpolate(
                upscaled.movedim(-1, 1),
                size=(target_height, target_width),
                mode="bicubic",
                align_corners=False,
            ).movedim(1, -1)
        parts.append(upscaled.clamp_(0.0, 1.0))
    return torch.cat(parts, dim=0)


class MVLongVideoPostprocess:
    CATEGORY = "video/postprocess"
    FUNCTION = "execute"
    RETURN_TYPES = ("VIDEO",)
    RETURN_NAMES = ("video",)

    @classmethod
    def INPUT_TYPES(cls):
        import folder_paths

        interp_models = folder_paths.get_filename_list("frame_interpolation")
        upscale_models = folder_paths.get_filename_list("upscale_models")
        return {
            "required": {
                "video": ("VIDEO",),
                "mode": (
                    ["interpolate_2x", "upscale_2x", "interpolate_upscale_2x"],
                    {"default": "interpolate_2x"},
                ),
                "interp_model_name": (
                    interp_models,
                    {"default": "film_net_fp16.safetensors" if "film_net_fp16.safetensors" in interp_models else interp_models[0]},
                ),
                "upscale_model_name": (
                    upscale_models,
                    {"default": "OmniSR_X4_DIV2K.safetensors" if "OmniSR_X4_DIV2K.safetensors" in upscale_models else upscale_models[0]},
                ),
                "chunk_frames": ("INT", {"default": 120, "min": 4, "max": 480, "step": 1}),
                "overlap_frames": ("INT", {"default": 2, "min": 0, "max": 24, "step": 1}),
                "target_scale": ("FLOAT", {"default": 2.0, "min": 1.01, "max": 4.0, "step": 0.05}),
                "crf": ("INT", {"default": 18, "min": 10, "max": 30, "step": 1}),
            }
        }

    def execute(
        self,
        video,
        mode,
        interp_model_name,
        upscale_model_name,
        chunk_frames,
        overlap_frames,
        target_scale,
        crf,
    ):
        import av
        from comfy import model_management
        from comfy_api.latest import InputImpl
        from comfy_extras.nodes_frame_interpolation import FrameInterpolate, FrameInterpolationModelLoader
        from comfy_extras.nodes_upscale_model import UpscaleModelLoader

        config = validate_options(mode, chunk_frames, overlap_frames)
        source = video.get_stream_source()
        if hasattr(source, "seek"):
            source.seek(0)

        source_width, source_height = video.get_dimensions()
        source_rate = video.get_frame_rate()
        output_rate = source_rate * 2 if config.interpolate else source_rate
        if config.interpolate:
            output_rate = Fraction(output_rate.numerator, output_rate.denominator)
        target_width, target_height = (
            output_dimensions(source_width, source_height, target_scale)
            if config.upscale
            else (source_width, source_height)
        )
        total_frames = int(video.get_frame_count())
        specs = chunk_plan(
            total_frames=total_frames,
            chunk_frames=chunk_frames,
            overlap_frames=overlap_frames if config.interpolate else 0,
        )

        interp_model = FrameInterpolationModelLoader().execute(interp_model_name)[0] if config.interpolate else None
        upscale_model = UpscaleModelLoader().execute(upscale_model_name)[0] if config.upscale else None

        temp_dir = tempfile.mkdtemp(prefix="mv-long-postprocess-")
        temp_video = os.path.join(temp_dir, "video-noaudio.mp4")
        final_path = os.path.join(temp_dir, "video.mp4")
        temp_input = None
        success = False

        try:
            input_source = source
            if not isinstance(source, str):
                temp_input = os.path.join(temp_dir, "source-video")
                with open(temp_input, "wb") as handle:
                    handle.write(source.read())
                input_source = temp_input

            input_container = av.open(input_source, mode="r")
            input_stream = next(stream for stream in input_container.streams if stream.type == "video")
            frame_iterator = iter(input_container.decode(input_stream))

            output_container = av.open(temp_video, mode="w")
            output_stream = output_container.add_stream("libx264", rate=output_rate)
            output_stream.width = target_width
            output_stream.height = target_height
            output_stream.pix_fmt = "yuv420p"
            output_stream.options = {"crf": str(crf), "preset": "medium"}

            previous_tail = None
            for index, spec in enumerate(specs):
                new_count = spec.length if index == 0 else spec.length - overlap_frames
                fresh = _read_frames(frame_iterator, new_count)
                if fresh is None:
                    break
                if index == 0:
                    chunk = fresh
                else:
                    chunk = __import__("torch").cat((previous_tail, fresh), dim=0)

                previous_tail = chunk[-overlap_frames:].clone() if config.interpolate else None
                processed = chunk
                if config.interpolate:
                    processed = FrameInterpolate().execute(interp_model, processed, 2)[0]
                    if spec.drop_output_frames:
                        processed = processed[spec.drop_output_frames:]
                if config.upscale:
                    processed = _upscale_frames(processed, upscale_model, target_width, target_height)

                for frame_index in range(processed.shape[0]):
                    array = processed[frame_index].mul(255.0).round().clamp_(0, 255).byte().cpu().numpy()
                    frame = av.VideoFrame.from_ndarray(array, format="rgb24")
                    frame = frame.reformat(width=target_width, height=target_height, format="yuv420p")
                    for packet in output_stream.encode(frame):
                        output_container.mux(packet)

            for packet in output_stream.encode():
                output_container.mux(packet)
            output_container.close()
            input_container.close()

            duration = float(total_frames / source_rate)
            command = [
                "ffmpeg",
                "-y",
                "-i",
                temp_video,
                "-i",
                input_source,
                "-map",
                "0:v:0",
                "-map",
                "1:a:0?",
                "-c:v",
                "copy",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-t",
                f"{duration:.6f}",
                "-movflags",
                "+faststart",
                final_path,
            ]
            subprocess.run(command, check=True, capture_output=True, text=True)
            model_management.soft_empty_cache()
            success = True

            def cleanup():
                try:
                    os.remove(final_path)
                except FileNotFoundError:
                    pass
                try:
                    os.rmdir(temp_dir)
                except OSError:
                    pass

            timer = threading.Timer(3600.0, cleanup)
            timer.daemon = True
            timer.start()

            class TemporaryVideoFromFile(InputImpl.VideoFromFile):
                def save_to(self, *args, **kwargs):
                    try:
                        return super().save_to(*args, **kwargs)
                    finally:
                        timer.cancel()
                        cleanup()

            return (TemporaryVideoFromFile(final_path),)
        finally:
            if temp_input and os.path.exists(temp_input):
                os.remove(temp_input)
            if os.path.exists(temp_video):
                os.remove(temp_video)
            if not success:
                try:
                    os.remove(final_path)
                except FileNotFoundError:
                    pass
                try:
                    os.rmdir(temp_dir)
                except OSError:
                    pass


NODE_CLASS_MAPPINGS = {"MVLongVideoPostprocess": MVLongVideoPostprocess}
NODE_DISPLAY_NAME_MAPPINGS = {"MVLongVideoPostprocess": "MV Long Video Postprocess"}
