package mvproduction

import (
	"context"
	"image"
	_ "image/png"
	"os"
	"path/filepath"
	"testing"
)

func TestExtractTailFrameSelectsFinalDecodedFrame(t *testing.T) {
	requireCommand(t, "ffmpeg")
	requireCommand(t, "ffprobe")
	dir := t.TempDir()
	video := filepath.Join(dir, "fixture.mp4")
	expected := filepath.Join(dir, "expected.png")
	actual := filepath.Join(dir, "tail.png")
	runCommand(t, "ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "testsrc=size=160x96:rate=10", "-frames:v", "10", "-c:v", "libx264", "-pix_fmt", "yuv420p", video)
	runCommand(t, "ffmpeg", "-y", "-v", "error", "-i", video, "-vf", "select=eq(n\\,9)", "-frames:v", "1", expected)

	result, err := ExtractTailFrame(context.Background(), video, actual)
	if err != nil {
		t.Fatal(err)
	}
	if result.Width != 160 || result.Height != 96 {
		t.Fatalf("size = %dx%d", result.Width, result.Height)
	}
	if !samePixels(t, expected, actual) {
		t.Fatal("tail frame differs from expected final decoded frame")
	}
}

func samePixels(t *testing.T, leftPath, rightPath string) bool {
	t.Helper()
	left := decodeImage(t, leftPath)
	right := decodeImage(t, rightPath)
	if left.Bounds() != right.Bounds() {
		return false
	}
	for y := left.Bounds().Min.Y; y < left.Bounds().Max.Y; y++ {
		for x := left.Bounds().Min.X; x < left.Bounds().Max.X; x++ {
			lr, lg, lb, la := left.At(x, y).RGBA()
			rr, rg, rb, ra := right.At(x, y).RGBA()
			if lr != rr || lg != rg || lb != rb || la != ra {
				return false
			}
		}
	}
	return true
}

func decodeImage(t *testing.T, path string) image.Image {
	t.Helper()
	file, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer file.Close()
	decoded, _, err := image.Decode(file)
	if err != nil {
		t.Fatal(err)
	}
	return decoded
}
