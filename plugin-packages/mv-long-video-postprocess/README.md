# MV Long Video Postprocess

独立 ComfyUI 节点，用于把超过单次补帧安全范围的长视频拆成重叠帧块，逐块执行补帧、超分或两者组合，再输出带原始音轨的视频。

## 节点

`MVLongVideoPostprocess`

输入：

- `video`：ComfyUI `VIDEO`
- `mode`：`interpolate_2x`、`upscale_2x`、`interpolate_upscale_2x`
- `interp_model_name`：默认 `film_net_fp16.safetensors`
- `upscale_model_name`：默认 `OmniSR_X4_DIV2K.safetensors`
- `chunk_frames`：默认120帧，24fps约5秒
- `overlap_frames`：补帧默认2帧
- `target_scale`：超分目标相对源视频的倍率，默认2.0
- `crf`：中间视频编码质量，默认18

输出仍交给 ComfyUI 标准 `SaveVideo` 节点保存。

## 处理逻辑

```text
源视频
-> 流式解码
-> 120帧分块
-> FILM 2x 补帧（可选）
-> OmniSR 纹理超分到目标尺寸（可选）
-> 重叠帧对齐与去重
-> H.264 中间视频
-> ffmpeg 重新封装完整原始音轨
-> MP4
```

补帧块保留2帧重叠。后续块丢弃前3帧输出，保证未重复帧且不跳过块间的半帧插值。

## 测试

```bash
PYTHONPATH=plugin-packages/mv-long-video-postprocess \
  python3 -m unittest discover -s plugin-packages/mv-long-video-postprocess/tests -v
```

## 边界

- 输入源最长受渠道合同控制，当前三个模型设置为40秒。
- 超分使用OmniSR原生4x，再缩放到渠道固定的2x目标尺寸。
- 音频只从源视频回封，模型处理链不重新生成声音。
- 真实GPU吞吐、长视频内存峰值和接缝质量需要手工生成验收。
