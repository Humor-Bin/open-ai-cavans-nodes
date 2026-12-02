package mvproduction

type TimedLyric struct {
	StartMs int64
	EndMs   int64
	Text    string
}

type SegmentOptions struct {
	MinDurationMs int64
	MaxDurationMs int64
	SplitMode     string
}

type SegmentPlan struct {
	Index   int
	StartMs int64
	EndMs   int64
	Text    string
}

type TailFrameInfo struct {
	Width       int
	Height      int
	TimestampMs int64
}
