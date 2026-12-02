package mvproduction

import (
	"context"
	"os"
	"os/exec"
	"path/filepath"
	"testing"
)

func TestWriteAudioSegmentsProducesMeasuredWAVFiles(t *testing.T) {
	requireCommand(t, "ffmpeg")
	requireCommand(t, "ffprobe")
	dir := t.TempDir()
	input := filepath.Join(dir, "input.wav")
	runCommand(t, "ffmpeg", "-y", "-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=12", "-ac", "2", "-ar", "48000", input)
	segments := []SegmentPlan{
		{Index: 1, StartMs: 0, EndMs: 5000},
		{Index: 2, StartMs: 5000, EndMs: 12000},
	}
	outputs, err := WriteAudioSegments(context.Background(), input, filepath.Join(dir, "segments"), segments)
	if err != nil {
		t.Fatal(err)
	}
	if len(outputs) != 2 {
		t.Fatalf("outputs = %d, want 2", len(outputs))
	}
	if got := probeDurationMs(t, outputs[0]); abs64(got-5000) > 20 {
		t.Fatalf("first duration = %d, want ~5000", got)
	}
	if got := probeDurationMs(t, outputs[1]); abs64(got-7000) > 20 {
		t.Fatalf("second duration = %d, want ~7000", got)
	}
}

func requireCommand(t *testing.T, name string) {
	t.Helper()
	if _, err := exec.LookPath(name); err != nil {
		t.Skipf("%s unavailable", name)
	}
}

func runCommand(t *testing.T, name string, args ...string) {
	t.Helper()
	command := exec.Command(name, args...)
	output, err := command.CombinedOutput()
	if err != nil {
		t.Fatalf("%s: %v\n%s", name, err, output)
	}
}

func probeDurationMs(t *testing.T, path string) int64 {
	t.Helper()
	info, err := os.Stat(path)
	if err != nil || info.Size() == 0 {
		t.Fatalf("output missing: %v", err)
	}
	return ProbeDurationMs(context.Background(), path)
}

func abs64(value int64) int64 {
	if value < 0 {
		return -value
	}
	return value
}
