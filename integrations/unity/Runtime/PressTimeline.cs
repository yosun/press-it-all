using System;

namespace PressItAll
{
    [Serializable]
    public struct PressFrame
    {
        public float time_seconds;
        public float gap_mm;
        public float force_n;
        public float work_j;
    }

    [Serializable]
    public sealed class PressTimeline
    {
        public string format;
        public int version;
        public string key;
        public PressFrame[] frames;

        public float Duration => frames[frames.Length - 1].time_seconds;

        public void Validate()
        {
            if (format != "press-it-all.timeline" || version != 1 ||
                string.IsNullOrEmpty(key) || frames == null || frames.Length < 2)
                throw new FormatException("Expected a Press It All timeline, version 1.");

            float previousTime = -1f;
            for (int i = 0; i < frames.Length; i++)
            {
                PressFrame frame = frames[i];
                if ((i == 0 && frame.time_seconds != 0f) ||
                    !Finite(frame.time_seconds) || frame.time_seconds <= previousTime ||
                    !Finite(frame.gap_mm) || frame.gap_mm < 0f ||
                    !Finite(frame.force_n) || !Finite(frame.work_j))
                    throw new FormatException($"Invalid timeline frame {i}.");
                previousTime = frame.time_seconds;
            }
        }

        // Call Validate once after parsing, then sample any time during playback.
        public PressFrame Sample(float timeSeconds)
        {
            if (float.IsNaN(timeSeconds))
                throw new ArgumentOutOfRangeException(nameof(timeSeconds));
            if (timeSeconds <= 0f) return frames[0];
            if (timeSeconds >= Duration) return frames[frames.Length - 1];

            int lo = 0;
            int hi = frames.Length - 1;
            while (hi - lo > 1)
            {
                int mid = lo + (hi - lo) / 2;
                if (frames[mid].time_seconds <= timeSeconds) lo = mid;
                else hi = mid;
            }

            PressFrame a = frames[lo];
            PressFrame b = frames[hi];
            float weight = (timeSeconds - a.time_seconds) / (b.time_seconds - a.time_seconds);
            return new PressFrame
            {
                time_seconds = timeSeconds,
                gap_mm = Blend(a.gap_mm, b.gap_mm, weight),
                force_n = Blend(a.force_n, b.force_n, weight),
                work_j = Blend(a.work_j, b.work_j, weight)
            };
        }

        private static bool Finite(float value) => !float.IsNaN(value) && !float.IsInfinity(value);
        private static float Blend(float a, float b, float weight) => (1f - weight) * a + weight * b;
    }
}
