package mvproduction

import (
	"fmt"
	"math"
	"strings"
)

type rawSegment struct {
	start int64
	end   int64
}

func PlanSegments(lyrics []TimedLyric, durationMs int64, opts SegmentOptions) ([]SegmentPlan, error) {
	if durationMs <= 0 {
		return nil, fmt.Errorf("源音频时长必须大于 0")
	}
	if len(lyrics) == 0 {
		return nil, fmt.Errorf("歌词时间轴为空")
	}
	if opts.MaxDurationMs <= 0 {
		opts.MaxDurationMs = 8000
	}
	if opts.MinDurationMs <= 0 {
		opts.MinDurationMs = 4000
	}
	if opts.MinDurationMs >= opts.MaxDurationMs {
		return nil, fmt.Errorf("最小分段时长必须小于最大分段时长")
	}
	normalized, err := NormalizeLyrics(lyrics, durationMs)
	if err != nil {
		return nil, err
	}

	raw := buildRawSegments(normalized, durationMs, opts.MaxDurationMs)
	raw = mergeShortSegments(raw, opts.MinDurationMs, opts.MaxDurationMs)
	if len(raw) == 0 {
		return nil, fmt.Errorf("无法生成有效分段")
	}

	result := make([]SegmentPlan, 0, len(raw))
	for index, item := range raw {
		if item.start < 0 || item.end > durationMs || item.end <= item.start {
			return nil, fmt.Errorf("生成的分段范围无效")
		}
		if index > 0 && item.start != raw[index-1].end {
			return nil, fmt.Errorf("分段之间存在空洞或重叠")
		}
		result = append(result, SegmentPlan{
			Index:   index + 1,
			StartMs: item.start,
			EndMs:   item.end,
			Text:    lyricTextForRange(normalized, item.start, item.end),
		})
	}
	if result[len(result)-1].EndMs != durationMs {
		return nil, fmt.Errorf("最后一段没有覆盖到源音频结尾")
	}
	return result, nil
}

func buildRawSegments(lyrics []TimedLyric, durationMs, maxMs int64) []rawSegment {
	if len(lyrics) == 0 {
		return splitRange(0, durationMs, maxMs)
	}
	var result []rawSegment
	cursor := int64(0)
	for _, lyric := range lyrics {
		if lyric.StartMs > cursor {
			result = append(result, splitRange(cursor, lyric.StartMs, maxMs)...)
		}
		start := maxInt64(cursor, lyric.StartMs)
		end := maxInt64(start, lyric.EndMs)
		if end > start {
			result = append(result, splitRange(start, end, maxMs)...)
		}
		cursor = maxInt64(cursor, end)
	}
	if cursor < durationMs {
		result = append(result, splitRange(cursor, durationMs, maxMs)...)
	}
	return result
}

func splitRange(start, end, maxMs int64) []rawSegment {
	if end <= start {
		return nil
	}
	count := int(math.Ceil(float64(end-start) / float64(maxMs)))
	if count <= 1 {
		return []rawSegment{{start: start, end: end}}
	}
	result := make([]rawSegment, 0, count)
	cursor := start
	for index := 1; index <= count; index++ {
		next := start + int64(math.Round(float64(end-start)*float64(index)/float64(count)))
		result = append(result, rawSegment{start: cursor, end: next})
		cursor = next
	}
	return result
}

func mergeShortSegments(items []rawSegment, minMs, maxMs int64) []rawSegment {
	if len(items) == 0 {
		return items
	}
	result := make([]rawSegment, 0, len(items))
	for _, item := range items {
		if len(result) == 0 {
			result = append(result, item)
			continue
		}
		last := &result[len(result)-1]
		combined := item.end - last.start
		if (last.end-last.start < minMs || item.end-item.start < minMs) && combined <= maxMs {
			last.end = item.end
			continue
		}
		result = append(result, item)
	}
	if len(result) > 1 && result[len(result)-1].end-result[len(result)-1].start < minMs {
		last := result[len(result)-1]
		prev := &result[len(result)-2]
		if last.end-prev.start <= maxMs {
			prev.end = last.end
			result = result[:len(result)-1]
		}
	}
	return result
}

func lyricTextForRange(lyrics []TimedLyric, start, end int64) string {
	var text []string
	for _, lyric := range lyrics {
		if lyric.StartMs < end && lyric.EndMs > start {
			text = append(text, lyric.Text)
		}
	}
	return strings.Join(text, "\n")
}

func maxInt64(a, b int64) int64 {
	if a > b {
		return a
	}
	return b
}
