package mvproduction

import (
	"strings"
	"testing"
)

func TestParseLRCSupportsBOMAndCentiseconds(t *testing.T) {
	got, err := ParseLRC([]byte("\xef\xbb\xbf[ar:artist]\r\n[00:01.20]第一句\r\n[00:03.45]第二句\r\n"))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 {
		t.Fatalf("len = %d, want 2", len(got))
	}
	if got[0].StartMs != 1200 || got[0].Text != "第一句" || got[1].StartMs != 3450 {
		t.Fatalf("unexpected lyrics: %+v", got)
	}
}

func TestParseSRTParsesMillisecondsAndMultilineText(t *testing.T) {
	got, err := ParseSRT([]byte("1\r\n00:00:01,250 --> 00:00:03,750\r\n第一行\r\n第二行\r\n\r\n2\r\n00:00:04,000 --> 00:00:05,000\r\n下一句\r\n"))
	if err != nil {
		t.Fatal(err)
	}
	if len(got) != 2 || got[0].StartMs != 1250 || got[0].EndMs != 3750 || got[0].Text != "第一行\n第二行" {
		t.Fatalf("unexpected lyrics: %+v", got)
	}
}

func TestParseLyricsRejectsInvalidAndOverlappingRanges(t *testing.T) {
	if _, err := ParseSRT([]byte("1\n00:00:03,000 --> 00:00:02,000\nbad\n")); err == nil || !strings.Contains(err.Error(), "第 2 行") {
		t.Fatalf("invalid range error = %v", err)
	}
	if _, err := NormalizeLyrics([]TimedLyric{{StartMs: 0, EndMs: 3000, Text: "a"}, {StartMs: 2500, EndMs: 4000, Text: "b"}}, 5000); err == nil {
		t.Fatal("expected overlap rejection")
	}
}
