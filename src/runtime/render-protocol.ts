import type { CubeLut } from '../domain/cube-lut';
import type { SourceId } from '../domain/project';
import type { FrameRate } from '../domain/frame-rate';
import type { RenderQuality } from '../domain/render-quality';
import type { TimelineValues } from '../domain/timeline';
import type {
  OutputSnapshot,
  OutputSurface,
  RenderSnapshot,
} from '../domain/render-snapshot';
import type { Live, Offsets } from './apply-offsets';
import type { FrameCost } from './frame-cost';
import type { ShaderHold } from './shader-pictures';
import type { ShaderState } from './shader-runner';

export type PictureFrame = VideoFrame | ImageBitmap;

export type PictureSlot = 0 | 1;

export type FadeFractionById = Record<string, number>;

export type PictureMix =
  | { show: PictureSlot }
  | {
      from: PictureSlot;
      to: PictureSlot;
      transition: 'crossfade' | 'black';
      progress: number;
    };

export type RenderStatus =
  | { state: 'ready' }
  | { state: 'unavailable' }
  | { state: 'failed'; detail: string };

export type CanvasTarget =
  | { kind: 'preview' }
  | { kind: 'output'; destinationId: string; monitor?: boolean }
  | { kind: 'stage' };

export type ToRenderWorker =
  | {
      type: 'canvas';
      id: string;
      target: CanvasTarget;
      canvas: OffscreenCanvas;
    }
  | { type: 'resize'; id: string; width: number; height: number }
  | { type: 'release'; id: string }
  | {
      type: 'scenes';
      snapshots: RenderSnapshot[];
      preview: string | undefined;
      held?: string;
    }
  | { type: 'outputs'; outputs: OutputSnapshot[] }
  | { type: 'stage'; surfaces: OutputSurface[] }
  | {
      type: 'frame';
      sourceId: SourceId;
      slot: PictureSlot;
      frame: PictureFrame;
    }
  | { type: 'clear'; sourceId: SourceId; slot?: PictureSlot }
  | { type: 'mix'; sourceId: SourceId; mix: PictureMix }
  | { type: 'offsets'; offsets: Offsets }
  | { type: 'live'; live: Live }
  | { type: 'timeline'; values: TimelineFrame }
  | { type: 'quality'; quality: RenderQuality }
  | { type: 'frame-rate'; rate: FrameRate }
  | { type: 'reset-history'; reset: HistoryReset }
  | { type: 'beat'; beat: number }
  | { type: 'table'; file: string; table: CubeLut | undefined }
  | { type: 'fades'; progress: FadeFractionById }
  | { type: 'show-mask'; owner: string | undefined }
  | {
      type: 'still';
      request: number;
      key: string;
      width: number;
      exact?: boolean;
    }
  | { type: 'shader-still'; request: number; sourceId: string; width: number }
  | { type: 'measure'; on: boolean }
  | { type: 'check-shaders'; request: number; fragments: string[] }
  | { type: 'shaders-allowed'; keys: string[] }
  | { type: 'shaders-held'; held: ShaderHold }
  | { type: 'record'; destinationId: string }
  | { type: 'record-stop' };

export type RecordRefusal = 'no-output' | 'size' | 'no-encoder' | 'busy';

export type RecordNews =
  | { type: 'record-started' }
  | { type: 'record-refused'; reason: RecordRefusal }
  | { type: 'record-data'; position: number; data: Uint8Array }
  | { type: 'record-ended'; ms: number; failed: boolean };

export interface HistoryReset {
  effects?: readonly string[];
  keys?: readonly string[];
}

export type TimelineFrame = Readonly<Record<string, TimelineValues>>;

export type FromRenderWorker =
  | { type: 'status'; status: RenderStatus }
  | { type: 'still'; request: number; picture: Blob | undefined }
  | { type: 'cost'; cost: FrameCost }
  | { type: 'drawn'; key: string }
  | {
      type: 'shaders-checked';
      request: number;
      logs: (string | undefined)[];
    }
  | { type: 'shader'; sourceId: string; state: ShaderState }
  | { type: 'shaders-unproven'; keys: string[] }
  | RecordNews;
