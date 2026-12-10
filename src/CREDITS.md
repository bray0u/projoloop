# Credits and sources of the code

One line per source file that follows an outside work, a specification or an idea. The license texts are in [THIRD_PARTY_NOTICES.md](../THIRD_PARTY_NOTICES.md).

## src/domain

| File | Source | What it takes |
| --- | --- | --- |
| `arrangements.ts` | Chaser by Hybrid Constructs, a Resolume Arena plugin | Idea credit. |
| `blend-formulas.ts` | W3C, Compositing and Blending Level 1 | The blend formulas; the non-separable modes use its Lum, ClipColor, SetLum, Sat and SetSat. |
| `cube-lut.ts` | Adobe, "Cube LUT Specification 1.0", 2013 | The .cube 3D color table format: keywords, then size³ lines of "r g b", red changing fastest. |
| `curve-points.ts` | Fritsch and Carlson, "Monotone Piecewise Cubic Interpolation", SIAM J. Numer. Anal. 17(2), 1980 | The Smooth curve's method only. |
| `osc-reader.ts` | OSC 1.0, opensoundcontrol.stanford.edu/spec-1_0.html | Read to the little Projoloop uses: the first value of each message. |
| `qr.ts` | ISO/IEC 18004 | The symbol. Its `VERSIONS` table is error correction level M for versions 1 to 6, from table 9; `penaltyOf` scores a symbol by section 7.8.3, and the lowest score picks the mask. |
| `qr.ts` | Project Nayuki's QR Code generator (MIT License), https://www.nayuki.io/page/qr-code-generator-library | The order of the format bits and of the zigzag. |

## src/effects

| File | Source | What it takes |
| --- | --- | --- |
| `emitter.ts` | WebGPU samples, `sample/particles` (Copyright 2019 WebGPU Samples Contributors, BSD-3-Clause), https://github.com/webgpu/webgpu-samples | The pool on the GPU, birth from a probability map, and the compute pass. Rewritten, not copied. Its shaders are in `src/runtime/emitter-shaders.ts`. |
| `emitter.ts` | MusicVisualizer's particles (the user's own app) | The first model of the motions. |
| `transform/perspective.ts` | Paul Heckbert, "Fundamentals of Texture Mapping and Image Warping", 1989 | The square-to-quad map: `pack` gives the shader its eight numbers a to h, x = (a u + b v + c) / (g u + h v + 1), y = (d u + e v + f) / (g u + h v + 1). |

## src/main

| File | Source | What it takes |
| --- | --- | --- |
| `camera-settings.ts` | Microsoft, "Launch the camera settings page", https://learn.microsoft.com/en-us/windows/apps/develop/camera/launch-camera-settings | The `ms-settings:camera` address of `CAMERA_SETTINGS_PAGE`. |

## src/runtime

| File | Source | What it takes |
| --- | --- | --- |
| `record-parts.ts` | Mediabunny 1.66.5 by Vanilagy (MPL-2.0), https://github.com/Vanilagy/mediabunny | Used as a library, unmodified: its fragmented MP4 writer takes the encoder's H.264 packets. |
| `effect-shader.ts` | Sigg and Hadwiger, "Fast Third-Order Texture Filtering", GPU Gems 2, chapter 20, 2005 | The B-spline's four weights each way folded into two filtered reads, in `softCombineShader`. The method only, no code taken. |
| `emitter-gpu.ts` | WebGPU samples, `sample/particles` (Copyright 2019 WebGPU Samples Contributors, BSD-3-Clause), https://github.com/webgpu/webgpu-samples | The compute pass over a pool kept on the GPU, and the square drawn per particle. |
| `emitter-shaders.ts` | WebGPU samples, `sample/particles` (Copyright 2019 WebGPU Samples Contributors, BSD-3-Clause), https://github.com/webgpu/webgpu-samples | The birth map's walk, the compute pass, the squares drawn per particle, and the random numbers. |
| `emitter-shaders.ts` | MusicVisualizer's particles (the user's own earlier app) | The motions. |
| `emitter-shaders.ts` | Craig Reynolds, boids (SIGGRAPH 1987) | Idea credit for Flock (`EMIT_FLOCK_SHADER`). No code taken. |
| `emitter-shaders.ts` | Nyland, Harris and Prins, "Fast N-Body Simulation with CUDA", GPU Gems 3, 2007 | The tiles of Flock: neighbors read 64 at a time from workgroup memory. No code taken. |
| `shader-noise.ts` | Mulberry32 | The random number generator of `bytesFrom`. |
| `shader-noise.ts` | Shadertoy's RGBA noise picture | Its layout: `NOISE_SHIFT` makes green and alpha the red and blue moved by 37 and 17 pixels, which pasted code reading two noise layers in one fetch counts on. |
| `shader-plan.ts` | FNV-1a, 32 bits | The hash of `shaderKey`; its test checks the published value for "ab", 4d2505ca. |
| `shaders.ts` | Inigo Quilez, "Polygon - distance 2D" (Copyright 2019 Inigo Quilez, MIT), https://www.shadertoy.com/view/wdBXRW; also https://iquilezles.org/articles/distfunctions2d/ | `SHAPE_DISTANCE` follows his `sdPolygon` line by line, in WGSL: the nearest point on each edge, and the three tests of the even-odd sign. |

## src/renderer

| File | Source | What it takes |
| --- | --- | --- |
| `fonts.css` | Inter, Space Grotesk and JetBrains Mono, through Fontsource, SIL Open Font License 1.1 (see `THIRD_PARTY_NOTICES.md`) | The three bundled typefaces: Inter for text, Space Grotesk for titles and pads, JetBrains Mono for numbers; Latin only, and only the weights used. |

## e2e

| File | Source | What it takes |
| --- | --- | --- |
| `fidelity.ts` | Z. Wang, A. C. Bovik, H. R. Sheikh and E. P. Simoncelli, "Image quality assessment: from error visibility to structural similarity", IEEE Transactions on Image Processing 13(4), 2004 | SSIM, written from the paper's formula and constants (11 by 11 Gaussian window, sigma 1.5, K1 0.01, K2 0.03), on brightness. No implementation was read. |
| `fidelity.ts` | ITU-R BT.601 | The Rec. 601 luma weights for brightness. |
