package mvproduction

import "testing"

func TestPlanSegmentsPartitionsSourceExactly(t *testing.T) {
	lyrics := []TimedLyric{
		{StartMs: 0, EndMs: 2500, Text: "第一句"},
		{StartMs: 2800, EndMs: 5900, Text: "第二句"},
		{StartMs: 6400, EndMs: 12000, Text: "第三句"},
	}
	got, err := PlanSegments(lyrics, 20000, SegmentOptions{MinDurationMs: 4000, MaxDurationMs: 8000, SplitMode: "lyric"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) == 0 || got[0].StartMs != 0 || got[len(got)-1].EndMs != 20000 {
		t.Fatalf("segments do not cover source: %+v", got)
	}
	for i := 1; i < len(got); i++ {
		if got[i].StartMs != got[i-1].EndMs {
			t.Fatalf("gap or overlap at %d: %+v", i, got[i-1:i+1])
		}
	}
}

func TestPlanSegmentsMergesShortPhrasesAndSplitsLongOnes(t *testing.T) {
	lyrics := []TimedLyric{
		{StartMs: 0, EndMs: 1000, Text: "一"},
		{StartMs: 1200, EndMs: 2200, Text: "二"},
		{StartMs: 2400, EndMs: 14000, Text: "很长的一句"},
	}
	got, err := PlanSegments(lyrics, 14000, SegmentOptions{MinDurationMs: 4000, MaxDurationMs: 8000, SplitMode: "balanced"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got) < 2 {
		t.Fatalf("expected long lyric split, got %+v", got)
	}
	for _, segment := range got {
		if segment.EndMs-segment.StartMs > 8000 {
			t.Fatalf("segment exceeds max: %+v", segment)
		}
	}
}

func TestPlanSegmentsRejectsInvalidOptionsAndDuration(t *testing.T) {
	if _, err := PlanSegments(nil, 5000, SegmentOptions{MinDurationMs: 4000, MaxDurationMs: 8000}); err == nil {
		t.Fatal("expected empty lyrics rejection")
	}
	if _, err := PlanSegments(nil, 5000, SegmentOptions{MinDurationMs: 8000, MaxDurationMs: 4000}); err == nil {
		t.Fatal("expected invalid option rejection")
	}
	if _, err := PlanSegments(nil, 0, SegmentOptions{MinDurationMs: 4000, MaxDurationMs: 8000}); err == nil {
		t.Fatal("expected invalid duration rejection")
	}
}
