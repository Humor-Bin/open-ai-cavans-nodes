package mvproduction

import (
	"context"
	"fmt"
	"math"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
)

func WriteAudioSegments(ctx context.Context, inputPath, outputDir string, segments []SegmentPlan) ([]string, error) {
	if len(segments) == 0 {
		return nil, fmt.Errorf("没有可写出的音频分段")
	}
	if err := os.MkdirAll(outputDir, 0o700); err != nil {
		return nil, fmt.Errorf("创建分段目录失败: %w", err)
	}
	outputs := make([]string, 0, len(segments))
	for _, segment := range segments {
		if segment.EndMs <= segment.StartMs {
			return nil, fmt.Errorf("第 %d 段范围无效", segment.Index)
		}
		output := filepath.Join(outputDir, fmt.Sprintf("segment_%03d.wav", segment.Index))
		start := strconv.FormatFloat(float64(segment.StartMs)/1000, 'f', 3, 64)
		end := strconv.FormatFloat(float64(segment.EndMs)/1000, 'f', 3, 64)
		cmd := exec.CommandContext(ctx, "ffmpeg", "-nostdin", "-y", "-v", "error", "-ss", start, "-to", end, "-i", inputPath,
			"-vn", "-ac", "2", "-ar", "48000", "-c:a", "pcm_s16le", output)
		detail, err := cmd.CombinedOutput()
		if err != nil {
			if ctx.Err() != nil {
				return nil, ctx.Err()
			}
			return nil, fmt.Errorf("切分第 %d 段失败: %s", segment.Index, tailOutput(detail))
		}
		info, err := os.Stat(output)
		if err != nil || info.Size() == 0 {
			return nil, fmt.Errorf("第 %d 段没有生成有效音频", segment.Index)
		}
		measured := ProbeDurationMs(ctx, output)
		expected := segment.EndMs - segment.StartMs
		if measured > 0 && math.Abs(float64(measured-expected)) > 20 {
			return nil, fmt.Errorf("第 %d 段时长偏差过大：期望 %dms，实际 %dms", segment.Index, expected, measured)
		}
		outputs = append(outputs, output)
	}
	return outputs, nil
}

func ProbeDurationMs(ctx context.Context, path string) int64 {
	cmd := exec.CommandContext(ctx, "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "default=noprint_wrappers=1:nokey=1", path)
	output, err := cmd.Output()
	if err != nil {
		return 0
	}
	seconds, err := strconv.ParseFloat(strings.TrimSpace(string(output)), 64)
	if err != nil || seconds < 0 {
		return 0
	}
	return int64(math.Round(seconds * 1000))
}

func tailOutput(output []byte) string {
	value := strings.TrimSpace(string(output))
	if len(value) > 400 {
		return value[len(value)-400:]
	}
	return value
}
