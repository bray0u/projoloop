import { text } from '../../domain/strings';

export function RecordFace({ time }: { time: string | undefined }) {
  return (
    <>
      <span
        className={time === undefined ? 'record-dot' : 'record-dot lit'}
        aria-hidden="true"
      >
        ●
      </span>
      {time === undefined ? (
        text('map.record')
      ) : (
        <span className="record-time">{time}</span>
      )}
    </>
  );
}
