import unittest

from mv_long_video_postprocess import (
    chunk_plan,
    mode_config,
    output_dimensions,
    validate_options,
)


class ChunkPlanTests(unittest.TestCase):
    def test_overlapping_interpolation_chunks_cover_every_frame(self):
        chunks = chunk_plan(total_frames=696, chunk_frames=120, overlap_frames=2)

        self.assertEqual((0, 120), (chunks[0].start, chunks[0].length))
        self.assertEqual((118, 120), (chunks[1].start, chunks[1].length))
        self.assertEqual(696, chunks[-1].start + chunks[-1].length)
        for previous, current in zip(chunks, chunks[1:]):
            self.assertEqual(previous.start + previous.length - 2, current.start)
        output_frames = sum(chunk.length * 2 - 1 - chunk.drop_output_frames for chunk in chunks)
        self.assertEqual(696 * 2 - 1, output_frames)

    def test_first_chunk_is_kept_and_later_overlap_is_dropped(self):
        chunks = chunk_plan(total_frames=24, chunk_frames=10, overlap_frames=2)

        self.assertEqual(0, chunks[0].drop_output_frames)
        self.assertEqual(3, chunks[1].drop_output_frames)

    def test_single_short_video_is_one_chunk(self):
        chunks = chunk_plan(total_frames=18, chunk_frames=120, overlap_frames=2)

        self.assertEqual(1, len(chunks))
        self.assertEqual((0, 18), (chunks[0].start, chunks[0].length))
        self.assertEqual(0, chunks[0].drop_output_frames)


class ModeTests(unittest.TestCase):
    def test_modes_enable_only_their_operations(self):
        interpolate = mode_config("interpolate_2x")
        upscale = mode_config("upscale_2x")
        enhance = mode_config("interpolate_upscale_2x")

        self.assertTrue(interpolate.interpolate)
        self.assertFalse(interpolate.upscale)
        self.assertFalse(upscale.interpolate)
        self.assertTrue(upscale.upscale)
        self.assertTrue(enhance.interpolate)
        self.assertTrue(enhance.upscale)

    def test_interpolation_requires_overlap(self):
        with self.assertRaisesRegex(ValueError, "overlap_frames"):
            validate_options("interpolate_2x", chunk_frames=120, overlap_frames=0)

    def test_target_dimensions_are_even(self):
        self.assertEqual((960, 1728), output_dimensions(480, 864, 2.0))
        self.assertEqual((958, 1726), output_dimensions(479, 863, 2.0))


if __name__ == "__main__":
    unittest.main()
