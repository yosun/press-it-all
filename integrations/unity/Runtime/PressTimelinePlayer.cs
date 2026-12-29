using System;
using UnityEngine;

namespace PressItAll
{
    [DisallowMultipleComponent]
    public sealed class PressTimelinePlayer : MonoBehaviour
    {
        [SerializeField] private TextAsset timeline;
        [SerializeField] private Transform movingDie;
        [Tooltip("Direction of increasing gap in the die parent's coordinate system.")]
        [SerializeField] private Vector3 gapAxis = Vector3.up;
        [Tooltip("Unity local units per metre of stroke travel.")]
        [Min(0f)] [SerializeField] private float unitsPerMetre = 1f;
        [SerializeField] private bool playOnStart = true;

        private PressTimeline stroke;
        private Vector3 restPosition;
        private bool playing;

        public PressFrame Current { get; private set; }
        public float Duration => stroke?.Duration ?? 0f;
        public bool IsPlaying => playing;
        public event Action<PressFrame> FrameChanged;

        private void Start()
        {
            if (stroke != null || timeline == null) return;
            try
            {
                Load(timeline);
                if (playOnStart) Play();
            }
            catch (Exception error) when (error is ArgumentException || error is FormatException)
            {
                Debug.LogError($"Press It All: {error.Message}", this);
            }
        }

        private void Update()
        {
            if (playing) Seek(Current.time_seconds + Time.deltaTime);
        }

        public void Load(TextAsset recording)
        {
            if (recording == null) throw new ArgumentNullException(nameof(recording));
            PressTimeline candidate = JsonUtility.FromJson<PressTimeline>(recording.text);
            if (candidate == null) throw new FormatException("The recording is empty.");
            candidate.Validate();

            if (stroke == null && movingDie != null) restPosition = movingDie.localPosition;
            playing = false;
            stroke = candidate;
            Seek(0f);
        }

        public void Play()
        {
            if (stroke == null) return;
            if (Current.time_seconds >= Duration) Seek(0f);
            playing = true;
        }

        public void Pause() => playing = false;

        public void ResetStroke()
        {
            Pause();
            Seek(0f);
        }

        public void Seek(float timeSeconds)
        {
            if (stroke == null) return;
            Current = stroke.Sample(timeSeconds);
            if (Current.time_seconds >= Duration) Pause();
            if (movingDie != null)
            {
                float gapChange = Current.gap_mm - stroke.frames[0].gap_mm;
                movingDie.localPosition = restPosition + gapAxis.normalized * (gapChange * 0.001f * unitsPerMetre);
            }
            FrameChanged?.Invoke(Current);
        }
    }
}
