import { gpuCost, type DrawOwner, type GpuCost } from './frame-cost';

export const TIMING_FEATURE: GPUFeatureName = 'timestamp-query';

export const MAX_TIMED_DRAWS = 256;

const MAX_WAITING = 4;

const STAMP_BYTES = 8;
const BYTES = MAX_TIMED_DRAWS * 2 * STAMP_BYTES;

export interface FrameTimer {
  writes(
    owner: DrawOwner,
    untilNext: boolean,
  ): GPURenderPassTimestampWrites | undefined;
  resolve(encoder: GPUCommandEncoder): void;
  read(): Promise<GpuCost | undefined>;
}

export class GpuTimer {
  private readonly queries: GPUQuerySet;
  private readonly resolved: GPUBuffer;
  private readonly free: GPUBuffer[] = [];
  private waiting = 0;

  constructor(private readonly device: GPUDevice) {
    this.queries = device.createQuerySet({
      type: 'timestamp',
      count: MAX_TIMED_DRAWS * 2,
    });
    this.resolved = device.createBuffer({
      size: BYTES,
      usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC,
    });
  }

  frame(): FrameTimer | undefined {
    if (this.waiting >= MAX_WAITING) return undefined;
    const owners: DrawOwner[] = [];
    const untilNext = new Set<number>();
    let tooMany = false;
    let target: GPUBuffer | undefined;
    return {
      writes: (owner, last) => {
        if (owners.length >= MAX_TIMED_DRAWS) {
          tooMany = true;
          return undefined;
        }
        if (last) untilNext.add(owners.length);
        owners.push(owner);
        const index = (owners.length - 1) * 2;
        return {
          querySet: this.queries,
          beginningOfPassWriteIndex: index,
          endOfPassWriteIndex: index + 1,
        };
      },
      resolve: (encoder) => {
        if (tooMany || owners.length === 0) return;
        const bytes = owners.length * 2 * STAMP_BYTES;
        target = this.readBuffer();
        encoder.resolveQuerySet(
          this.queries,
          0,
          owners.length * 2,
          this.resolved,
          0,
        );
        encoder.copyBufferToBuffer(this.resolved, 0, target, 0, bytes);
      },
      read: () =>
        target
          ? this.read(target, owners, untilNext)
          : Promise.resolve(undefined),
    };
  }

  private readBuffer(): GPUBuffer {
    this.waiting += 1;
    return (
      this.free.pop() ??
      this.device.createBuffer({
        size: BYTES,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      })
    );
  }

  private async read(
    buffer: GPUBuffer,
    owners: readonly DrawOwner[],
    untilNext: ReadonlySet<number>,
  ): Promise<GpuCost | undefined> {
    try {
      const bytes = owners.length * 2 * STAMP_BYTES;
      await buffer.mapAsync(GPUMapMode.READ, 0, bytes);
      const stamps = new BigInt64Array(
        buffer.getMappedRange(0, bytes).slice(0),
      );
      buffer.unmap();
      this.free.push(buffer);
      return gpuCost(owners, stamps, untilNext);
    } catch {
      return undefined;
    } finally {
      this.waiting -= 1;
    }
  }
}
