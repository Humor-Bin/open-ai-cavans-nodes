package mvproduction

import (
	"fmt"
	"regexp"
	"sort"
	"strconv"
	"strings"
)

var (
	lrcTimestampPattern = regexp.MustCompile(`\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]`)
	srtRangePattern     = regexp.MustCompile(`^\s*(\d{1,3}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{1,3}):(\d{2}):(\d{2}),(\d{3})`)
)

func ParseLRC(data []byte) ([]TimedLyric, error) {
	lines := splitTextLines(data)
	type timedText struct {
		start int64
		text  string
		line  int
	}
	var entries []timedText
	for lineIndex, raw := range lines {
		lineNo := lineIndex + 1
		matches := lrcTimestampPattern.FindAllStringSubmatchIndex(raw, -1)
		if len(matches) == 0 {
			continue
		}
		text := strings.TrimSpace(lrcTimestampPattern.ReplaceAllString(raw, ""))
		if strings.HasPrefix(strings.ToLower(text), "by:") || strings.HasPrefix(strings.ToLower(text), "ar:") || strings.HasPrefix(strings.ToLower(text), "ti:") || strings.HasPrefix(strings.ToLower(text), "al:") {
			continue
		}
		if text == "" {
			continue
		}
		for _, match := range matches {
			minutes, _ := strconv.ParseInt(raw[match[2]:match[3]], 10, 64)
			seconds, _ := strconv.ParseInt(raw[match[4]:match[5]], 10, 64)
			fraction := int64(0)
			if match[6] >= 0 {
				digits := raw[match[6]:match[7]]
				value, _ := strconv.ParseInt(digits, 10, 64)
				switch len(digits) {
				case 1:
					fraction = value * 100
				case 2:
					fraction = value * 10
				case 3:
					fraction = value
				}
			}
			entries = append(entries, timedText{start: minutes*60_000 + seconds*1_000 + fraction, text: text, line: lineNo})
		}
	}
	if len(entries) == 0 {
		return nil, fmt.Errorf("LRC 中没有有效的时间戳歌词")
	}
	sort.SliceStable(entries, func(i, j int) bool { return entries[i].start < entries[j].start })
	lyrics := make([]TimedLyric, 0, len(entries))
	for index, entry := range entries {
		end := entry.start
		if index+1 < len(entries) && entries[index+1].start > entry.start {
			end = entries[index+1].start
		}
		if end <= entry.start {
			end = entry.start + 1
		}
		lyrics = append(lyrics, TimedLyric{StartMs: entry.start, EndMs: end, Text: entry.text})
	}
	if _, err := NormalizeLyrics(lyrics, lyrics[len(lyrics)-1].EndMs+1); err != nil {
		return nil, fmt.Errorf("LRC 第 %d 行附近：%w", entries[len(entries)-1].line, err)
	}
	return lyrics, nil
}

func ParseSRT(data []byte) ([]TimedLyric, error) {
	lines := splitTextLines(data)
	var result []TimedLyric
	for index := 0; index < len(lines); {
		for index < len(lines) && strings.TrimSpace(lines[index]) == "" {
			index++
		}
		if index >= len(lines) {
			break
		}
		if isDecimal(strings.TrimSpace(lines[index])) {
			index++
		}
		lineNo := index + 1
		if index >= len(lines) {
			return nil, fmt.Errorf("SRT 第 %d 行缺少时间轴", lineNo)
		}
		match := srtRangePattern.FindStringSubmatch(lines[index])
		if len(match) == 0 {
			return nil, fmt.Errorf("SRT 第 %d 行时间格式无效", lineNo)
		}
		start := srtTimeMs(match[1], match[2], match[3], match[4])
		end := srtTimeMs(match[5], match[6], match[7], match[8])
		if end <= start {
			return nil, fmt.Errorf("SRT 第 %d 行结束时间必须晚于开始时间", lineNo)
		}
		index++
		var textLines []string
		for index < len(lines) && strings.TrimSpace(lines[index]) != "" {
			textLines = append(textLines, strings.TrimSpace(lines[index]))
			index++
		}
		text := strings.TrimSpace(strings.Join(textLines, "\n"))
		if text == "" {
			return nil, fmt.Errorf("SRT 第 %d 行字幕正文为空", lineNo)
		}
		result = append(result, TimedLyric{StartMs: start, EndMs: end, Text: text})
	}
	if len(result) == 0 {
		return nil, fmt.Errorf("SRT 中没有有效字幕")
	}
	return NormalizeLyrics(result, result[len(result)-1].EndMs)
}

func NormalizeLyrics(lyrics []TimedLyric, durationMs int64) ([]TimedLyric, error) {
	if len(lyrics) == 0 {
		return nil, fmt.Errorf("歌词时间轴为空")
	}
	result := append([]TimedLyric(nil), lyrics...)
	sort.SliceStable(result, func(i, j int) bool { return result[i].StartMs < result[j].StartMs })
	for index := range result {
		result[index].Text = strings.TrimSpace(result[index].Text)
		if result[index].StartMs < 0 {
			return nil, fmt.Errorf("歌词开始时间不能为负数")
		}
		if result[index].EndMs <= result[index].StartMs {
			if index+1 < len(result) && result[index+1].StartMs > result[index].StartMs {
				result[index].EndMs = result[index+1].StartMs
			} else if durationMs > result[index].StartMs {
				result[index].EndMs = durationMs
			} else {
				return nil, fmt.Errorf("歌词结束时间无效")
			}
		}
		if durationMs > 0 && result[index].EndMs > durationMs {
			result[index].EndMs = durationMs
		}
		if result[index].EndMs <= result[index].StartMs {
			return nil, fmt.Errorf("歌词超出源音频时长")
		}
		if index > 0 && result[index].StartMs < result[index-1].EndMs {
			return nil, fmt.Errorf("歌词时间重叠")
		}
	}
	return result, nil
}

func splitTextLines(data []byte) []string {
	text := strings.TrimPrefix(string(data), "\ufeff")
	text = strings.ReplaceAll(text, "\r\n", "\n")
	text = strings.ReplaceAll(text, "\r", "\n")
	return strings.Split(text, "\n")
}

func isDecimal(value string) bool {
	if value == "" {
		return false
	}
	for _, char := range value {
		if char < '0' || char > '9' {
			return false
		}
	}
	return true
}

func srtTimeMs(hours, minutes, seconds, millis string) int64 {
	h, _ := strconv.ParseInt(hours, 10, 64)
	m, _ := strconv.ParseInt(minutes, 10, 64)
	s, _ := strconv.ParseInt(seconds, 10, 64)
	ms, _ := strconv.ParseInt(millis, 10, 64)
	return h*3_600_000 + m*60_000 + s*1_000 + ms
}
