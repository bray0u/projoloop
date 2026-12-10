import { text } from '../../domain/strings';
import { MIN_CONFIDENCE } from '../audio/beat-detect';

export const CONFIDENCE_BARS = 5;

export function litBars(confidence: number): number {
  return Math.max(0, Math.ceil(confidence * CONFIDENCE_BARS - 1e-9));
}

export function ConfidenceMeter({ confidence }: { confidence: number | null }) {
  if (confidence === null) return null;
  const percent = Math.round(confidence * 100);
  const lit = litBars(confidence);
  const threshold = litBars(MIN_CONFIDENCE);
  return (
    <span
      role="meter"
      aria-label={text('beat.confidence')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      data-tip={text('beat.confidence.value', { percent: String(percent) })}
      className={
        confidence < MIN_CONFIDENCE
          ? 'confidence-meter untrusted'
          : 'confidence-meter'
      }
    >
      {Array.from({ length: CONFIDENCE_BARS }, (_, index) => (
        <span
          key={index}
          className={[
            index < lit ? 'on' : '',
            index === threshold ? 'threshold' : '',
          ]
            .filter(Boolean)
            .join(' ')}
        />
      ))}
    </span>
  );
}
