import { beforeAll, describe, expect, it } from 'vitest';
import { FakeDevice, installGpuGlobals } from './fake-gpu';
import { MASK_CUT_SHADER } from './shaders';

beforeAll(() => {
  installGpuGlobals();
});

function cut() {
  const device = new FakeDevice();
  const pipeline = device.createRenderPipeline({
    layout: 'auto',
    vertex: { module: { code: MASK_CUT_SHADER } },
  });
  const texture = device.createTexture({
    size: [1, 1],
    format: 'rgba8unorm',
    usage: 0,
  });
  const levels = device.createBuffer({ size: 16 });
  return { device, pipeline, texture, levels };
}

describe('the fake GPU', () => {
  it('refuses a binding of another kind than its shader declares', () => {
    const { device, pipeline, texture } = cut();
    expect(() =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: [
          { binding: 0, resource: texture.createView() },
          { binding: 1, resource: texture.createView() },
        ],
      }),
    ).toThrow('Binding 0 of mask_cut is a sampler, given a texture.');
  });

  it('refuses a group that leaves out a binding its shader reads', () => {
    const { device, pipeline, texture } = cut();
    const entries = [
      { binding: 0, resource: device.createSampler() },
      { binding: 1, resource: texture.createView() },
      { binding: 2, resource: texture.createView() },
    ];
    const group = (count: number) => () =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: entries.slice(0, count),
      });
    expect(group(2)).toThrow('Binding 2 of mask_cut is read and not given.');
    expect(group(3)).not.toThrow();
  });

  it('refuses a binding its shader declares but never reads', () => {
    const device = new FakeDevice();
    const buffer = { buffer: device.createBuffer({ size: 16 }) };
    const code = `@group(0) @binding(0) var<uniform> read: vec4f;
@group(0) @binding(1) var<uniform> spare: vec4f;
@compute @workgroup_size(1) fn main() { _ = read; }`;
    const pipeline = device.createComputePipeline({
      compute: { module: { code } },
    });
    const group = (count: number) => () =>
      device.createBindGroup({
        layout: pipeline.getBindGroupLayout(0),
        entries: Array.from({ length: count }, (_, binding) => ({
          binding,
          resource: buffer,
        })),
      });
    expect(group(2)).toThrow(/Binding 1 of .* is never read/);
    expect(group(1)).not.toThrow();
  });

  it('refuses a draw with a group set at another slot than its layout', () => {
    const { device, pipeline, texture, levels } = cut();
    const second = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(1),
      entries: [{ binding: 0, resource: { buffer: levels } }],
    });
    const pass = device.createCommandEncoder().beginRenderPass({
      colorAttachments: [
        {
          view: texture.createView(),
          loadOp: 'clear',
          clearValue: [0, 0, 0, 0],
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(0, second);
    pass.setBindGroup(1, second);
    expect(() => {
      pass.draw(3);
    }).toThrow('Group 0 of mask_cut made from layout 1 of mask_cut.');
  });

  it('refuses a draw that leaves out a group its shader declares', () => {
    const { device, pipeline, texture, levels } = cut();
    const second = device.createBindGroup({
      layout: pipeline.getBindGroupLayout(1),
      entries: [{ binding: 0, resource: { buffer: levels } }],
    });
    const pass = device.createCommandEncoder().beginRenderPass({
      colorAttachments: [
        {
          view: texture.createView(),
          loadOp: 'clear',
          clearValue: [0, 0, 0, 0],
        },
      ],
    });
    pass.setPipeline(pipeline);
    pass.setBindGroup(1, second);
    expect(() => {
      pass.draw(3);
    }).toThrow('Group 0 of mask_cut is not set.');
  });
});
