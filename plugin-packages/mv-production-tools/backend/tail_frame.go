package mvproduction

import (
	"context"
	"fmt"
	"image"
	_ "image/png"
	"io"
	"os"
	"os/exec"
	"path/filepath"
	"sort"
	"strings"
)

func ExtractTailFrame(ctx context.Context, inputPath, outputPath string) (TailFrameInfo, error) {
	tempDir, err := os.MkdirTemp("", "mv-tail-frame-*")
	if err != nil {
		return TailFrameInfo{}, fmt.Errorf("创建尾帧临时目录失败: %w", err)
	}
	defer os.RemoveAll(tempDir)

	pattern := filepath.Join(tempDir, "frame_%06d.png")
	cmd := exec.CommandContext(ctx, "ffmpeg", "-nostdin", "-y", "-v", "error", "-sseof", "-2", "-i", inputPath,
		"-an", "-vsync", "0", "-start_number", "1", pattern)
	if output, runErr := cmd.CombinedOutput(); runErr != nil {
		if ctx.Err() != nil {
			return TailFrameInfo{}, ctx.Err()
		}
		return TailFrameInfo{}, fmt.Errorf("解码视频尾帧失败: %s", tailOutput(output))
	}
	entries, err := filepath.Glob(filepath.Join(tempDir, "frame_*.png"))
	if err != nil || len(entries) == 0 {
		return TailFrameInfo{}, fmt.Errorf("视频尾帧窗口没有可解码画面")
	}
	sort.Strings(entries)
	selected := entries[len(entries)-1]
	if err := copyPrivateFile(selected, outputPath); err != nil {
		return TailFrameInfo{}, err
	}
	file, err := os.Open(outputPath)
	if err != nil {
		return TailFrameInfo{}, fmt.Errorf("读取尾帧结果失败: %w", err)
	}
	decoded, _, err := image.Decode(file)
	file.Close()
	if err != nil {
		return TailFrameInfo{}, fmt.Errorf("尾帧图片解码失败: %w", err)
	}
	bounds := decoded.Bounds()
	return TailFrameInfo{
		Width:       bounds.Dx(),
		Height:      bounds.Dy(),
		TimestampMs: ProbeDurationMs(ctx, inputPath),
	}, nil
}

func copyPrivateFile(source, target string) error {
	input, err := os.Open(source)
	if err != nil {
		return fmt.Errorf("打开尾帧结果失败: %w", err)
	}
	defer input.Close()
	output, err := os.OpenFile(target, os.O_CREATE|os.O_TRUNC|os.O_WRONLY, 0o600)
	if err != nil {
		return fmt.Errorf("创建尾帧结果失败: %w", err)
	}
	_, copyErr := io.Copy(output, input)
	closeErr := output.Close()
	if copyErr != nil {
		return fmt.Errorf("写入尾帧结果失败: %w", copyErr)
	}
	if closeErr != nil {
		return fmt.Errorf("关闭尾帧结果失败: %w", closeErr)
	}
	return nil
}

func commandDetail(output []byte) string {
	return strings.TrimSpace(string(output))
}
