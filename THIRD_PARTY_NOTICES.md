# Third-party notices

Projoloop is free software under the GNU General Public License, version 3 or (at your option) any later version. Its full source, with the Ableton Link and asio source compiled into its Link add-on, is in its public repository: https://github.com/bray0u/projoloop, at the tag of this version.

In the portable app, the `licenses` folder holds Projoloop's license, the license file of each package below that ships, Link's two license files and asio's. Electron's own are beside the app (`LICENSE`, `LICENSES.chromium.html`).

The sections below distinguish the packages the application uses now, and packages used by the removed prototype. Exact versions are pinned in `package.json` and `package-lock.json`.

## Current packages

Used as published, with no local modifications.

Shipped with the application:

| Package | Version | License | Use and release obligations |
| --- | --- | --- | --- |
| [Electron](https://github.com/electron/electron) | 45.6.2 | MIT | Desktop application shell. Ship its license and the Chromium and Node.js notices it bundles (`LICENSE`, `LICENSES.chromium.html`). |
| [React](https://github.com/facebook/react) | 19.3.1 | MIT | Interface. Retain upstream copyright and license notices in distributed copies. |
| [React DOM](https://github.com/facebook/react) | 19.3.1 | MIT | Interface. Retain upstream copyright and license notices in distributed copies. |
| [Scheduler](https://github.com/facebook/react) | 0.28.0 | MIT | React DOM runtime dependency. Retain upstream copyright and license notices in distributed copies. |
| [Zod](https://github.com/colinhacks/zod) | 4.6.7 | MIT | Validation of project files and messages. Retain upstream copyright and license notices in distributed copies. |
| [Zustand](https://github.com/pmndrs/zustand) | 5.1.0 | MIT | Project and interface-session stores. Retain upstream copyright and license notices in distributed copies. |
| [Immer](https://github.com/immerjs/immer) | 11.2.10 | MIT | Committed edits and the patches behind Undo and Redo. Retain upstream copyright and license notices in distributed copies. |
| [Inter](https://github.com/rsms/inter), through `@fontsource/inter` | 5.3.0 | OFL-1.1 | Interface text. Font files (Latin, weights 400 to 700) are bundled unmodified. Ship the copyright notice ("Copyright 2016 The Inter Project Authors") and the SIL Open Font License 1.1 text; do not sell the font files on their own. |
| [Space Grotesk](https://github.com/floriankarsten/space-grotesk), through `@fontsource/space-grotesk` | 5.3.0 | OFL-1.1 | Titles and pads. Font files (Latin, weights 500 and 700) are bundled unmodified. Ship the copyright notice ("Copyright 2020 The Space Grotesk Project Authors") and the SIL Open Font License 1.1 text; do not sell the font files on their own. |
| [JetBrains Mono](https://github.com/JetBrains/JetBrainsMono), through `@fontsource/jetbrains-mono` | 5.3.0 | OFL-1.1 | Numbers. Font files (Latin, weights 400 and 600) are bundled unmodified. Ship the copyright notice ("Copyright 2020 The JetBrains Mono Project Authors") and the SIL Open Font License 1.1 text; do not sell the font files on their own. |
| [Ableton Link](https://github.com/Ableton/link) | 4.1.1 (tag `Link-4.1.1`, commit `5ba907a`) | GPL-2.0-or-later | Tempo source: headers vendored unmodified in `native/link/vendor/link/`, compiled into the Link add-on. Copyright 2016, Ableton AG, Berlin. Ship its license (`LICENSE.md`, `GNU-GPL-v2.0.md`) and the corresponding source; Projoloop is distributed under GPL-3.0, which GPL-2.0-or-later allows. |
| [Mediabunny](https://github.com/Vanilagy/mediabunny) | 1.66.5 | MPL-2.0 | Writes a recorded output into a fragmented MP4 file, bundled into the render worker unmodified. Copyright Vanilagy. MPL-2.0 covers its own files only: ship its license text (in [MPL-2.0 text](#mpl-20-text) below) and say where its source is (its repository, or the `mediabunny` package on npm). |
| [asio](https://github.com/chriskohlhoff/asio) (standalone) | 1.38.2 (commit `8806a68`, Link's submodule) | BSL-1.0 | Link's networking, compiled into the Link add-on; headers vendored unmodified in `native/link/vendor/asio/`. Copyright Christopher M. Kohlhoff. Ship `LICENSE_1_0.txt` with the source; a binary needs no notice under BSL-1.0. |

Development only, not shipped: Vite 8.3.8, @vitejs/plugin-react 6.3.0, Vitest and @vitest/coverage-v8 5.1.1, happy-dom 21.0.4, Testing Library (react 16.3.3, dom 10.4.2, jest-dom 8.0.0), ESLint 10.15.0, @eslint/js 10.0.1, typescript-eslint 8.72.2, Prettier 3.10.1, eslint-config-prettier 10.1.8, and the type declarations for React, React DOM, and Node (all MIT); TypeScript 6.0.3 and Playwright 1.65.1 (Apache-2.0); Electron Forge 8.0.1 (`@electron-forge/cli`, `@electron-forge/maker-zip`, MIT), which packs the portable zip. Their notices apply only if the tools themselves are distributed.

## Planned material without entries yet

Accepted direction names third-party material that is not adopted yet. Each item receives a full entry in the same change that adds it:

- Built-in fonts for the Text source, under the SIL Open Font License; families not chosen yet.
- `gl-matrix` and `hls.js` (both accepted in the coding guide, not installed yet).

## Code and ideas

Code read while building an effect or a feature is credited here, ideas included, and in a comment at the top of each file that uses it.

| Source | Used in | Copyright | License |
| --- | --- | --- | --- |
| [WebGPU samples, `sample/particles`](https://github.com/webgpu/webgpu-samples) | The emitter engine: `src/effects/emitter.ts`, `src/runtime/emitter-shaders.ts`, `src/runtime/emitter-gpu.ts`. Particles born where a probability map of the picture says, found by walking its levels from one cell down; the random-number generator; a compute pass and a square drawn per particle. Rewritten for Projoloop, not copied as is. | Copyright 2019 WebGPU Samples Contributors | BSD-3-Clause |
| [Inigo Quilez, "Polygon - distance 2D"](https://www.shadertoy.com/view/wdBXRW) (Shadertoy, 2019), also on [2D distance functions](https://iquilezles.org/articles/distfunctions2d/) | Output masks and surface shapes: `shapeDistance` in `src/runtime/shaders.ts` follows his `sdPolygon` line by line, translated to WGSL: the nearest point on each edge, and the three tests of the even-odd sign. | Copyright 2019 Inigo Quilez | MIT, as the Shadertoy page lists it (read 2026-12-09); text below |
| [Project Nayuki, QR Code generator library](https://www.nayuki.io/page/qr-code-generator-library) | Remote's code to scan: `src/domain/qr.ts`. The order of the format bits and of the zigzag that places the data. The symbol itself is ISO/IEC 18004's. Written for Projoloop (byte mode, level M, versions 1 to 6), not copied as is. | Copyright Project Nayuki | MIT |

The WebGPU samples' license, as its `LICENSE.txt` gives it:

```text
Copyright 2019 WebGPU Samples Contributors

Redistribution and use in source and binary forms, with or without
modification, are permitted provided that the following conditions are met:

   1. Redistributions of source code must retain the above copyright notice,
      this list of conditions and the following disclaimer.

   2. Redistributions in binary form must reproduce the above copyright notice,
      this list of conditions and the following disclaimer in the documentation
      and/or other materials provided with the distribution.

   3. Neither the name of the copyright holder nor the names of its
      contributors may be used to endorse or promote products derived from this
      software without specific prior written permission.

THIS SOFTWARE IS PROVIDED BY THE COPYRIGHT HOLDERS AND CONTRIBUTORS "AS IS"
AND ANY EXPRESS OR IMPLIED WARRANTIES, INCLUDING, BUT NOT LIMITED TO, THE
IMPLIED WARRANTIES OF MERCHANTABILITY AND FITNESS FOR A PARTICULAR PURPOSE ARE
DISCLAIMED. IN NO EVENT SHALL THE COPYRIGHT HOLDER OR CONTRIBUTORS BE LIABLE
FOR ANY DIRECT, INDIRECT, INCIDENTAL, SPECIAL, EXEMPLARY, OR CONSEQUENTIAL
DAMAGES (INCLUDING, BUT NOT LIMITED TO, PROCUREMENT OF SUBSTITUTE GOODS OR
SERVICES; LOSS OF USE, DATA, OR PROFITS; OR BUSINESS INTERRUPTION) HOWEVER
CAUSED AND ON ANY THEORY OF LIABILITY, WHETHER IN CONTRACT, STRICT LIABILITY,
OR TORT (INCLUDING NEGLIGENCE OR OTHERWISE) ARISING IN ANY WAY OUT OF THE USE
OF THIS SOFTWARE, EVEN IF ADVISED OF THE POSSIBILITY OF SUCH DAMAGE.
```

The license of Inigo Quilez's polygon distance:

```text
The MIT License
Copyright 2019 Inigo Quilez

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in
all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## Removed prototype packages

These versions were recorded from the former lockfile. The packages were used as published, with no local modifications.

| Package | Version | License | Use and release obligations |
| --- | --- | --- | --- |
| [React](https://github.com/react/react/tree/main/packages/react) | 19.3.1 | MIT | Editor runtime. Retain upstream copyright and license notices in distributed copies. |
| [React DOM](https://github.com/react/react/tree/main/packages/react-dom) | 19.3.1 | MIT | Browser editor runtime. Retain upstream copyright and license notices in distributed copies. |
| [Scheduler](https://github.com/react/react/tree/main/packages/scheduler) | 0.28.0 | MIT | React DOM runtime dependency. Retain upstream copyright and license notices in distributed copies. |
| [Vite](https://github.com/vitejs/vite) | 8.3.6 | MIT | Development and build tool. Retain its notices if distributing the tool. |
| [TypeScript](https://github.com/microsoft/TypeScript) | 7.0.2 | Apache-2.0 | Type checker. Retain its license and applicable notices if distributing the tool. |
| [React and React DOM type declarations](https://github.com/DefinitelyTyped/DefinitelyTyped) | 19.3.0 each | MIT | Development-only declarations. Retain their notices if distributing the declarations. |

Before publishing a build or documentation artifact, include the upstream license texts and copyright notices required for the material that ships with it.

## MPL-2.0 text

The license of Mediabunny, as its package ships it.

```text
Mozilla Public License Version 2.0
==================================

1. Definitions
--------------

1.1. "Contributor"
    means each individual or legal entity that creates, contributes to
    the creation of, or owns Covered Software.

1.2. "Contributor Version"
    means the combination of the Contributions of others (if any) used
    by a Contributor and that particular Contributor's Contribution.

1.3. "Contribution"
    means Covered Software of a particular Contributor.

1.4. "Covered Software"
    means Source Code Form to which the initial Contributor has attached
    the notice in Exhibit A, the Executable Form of such Source Code
    Form, and Modifications of such Source Code Form, in each case
    including portions thereof.

1.5. "Incompatible With Secondary Licenses"
    means

    (a) that the initial Contributor has attached the notice described
        in Exhibit B to the Covered Software; or

    (b) that the Covered Software was made available under the terms of
        version 1.1 or earlier of the License, but not also under the
        terms of a Secondary License.

1.6. "Executable Form"
    means any form of the work other than Source Code Form.

1.7. "Larger Work"
    means a work that combines Covered Software with other material, in
    a separate file or files, that is not Covered Software.

1.8. "License"
    means this document.

1.9. "Licensable"
    means having the right to grant, to the maximum extent possible,
    whether at the time of the initial grant or subsequently, any and
    all of the rights conveyed by this License.

1.10. "Modifications"
    means any of the following:

    (a) any file in Source Code Form that results from an addition to,
        deletion from, or modification of the contents of Covered
        Software; or

    (b) any new file in Source Code Form that contains any Covered
        Software.

1.11. "Patent Claims" of a Contributor
    means any patent claim(s), including without limitation, method,
    process, and apparatus claims, in any patent Licensable by such
    Contributor that would be infringed, but for the grant of the
    License, by the making, using, selling, offering for sale, having
    made, import, or transfer of either its Contributions or its
    Contributor Version.

1.12. "Secondary License"
    means either the GNU General Public License, Version 2.0, the GNU
    Lesser General Public License, Version 2.1, the GNU Affero General
    Public License, Version 3.0, or any later versions of those
    licenses.

1.13. "Source Code Form"
    means the form of the work preferred for making modifications.

1.14. "You" (or "Your")
    means an individual or a legal entity exercising rights under this
    License. For legal entities, "You" includes any entity that
    controls, is controlled by, or is under common control with You. For
    purposes of this definition, "control" means (a) the power, direct
    or indirect, to cause the direction or management of such entity,
    whether by contract or otherwise, or (b) ownership of more than
    fifty percent (50%) of the outstanding shares or beneficial
    ownership of such entity.

2. License Grants and Conditions
--------------------------------

2.1. Grants

Each Contributor hereby grants You a world-wide, royalty-free,
non-exclusive license:

(a) under intellectual property rights (other than patent or trademark)
    Licensable by such Contributor to use, reproduce, make available,
    modify, display, perform, distribute, and otherwise exploit its
    Contributions, either on an unmodified basis, with Modifications, or
    as part of a Larger Work; and

(b) under Patent Claims of such Contributor to make, use, sell, offer
    for sale, have made, import, and otherwise transfer either its
    Contributions or its Contributor Version.

2.2. Effective Date

The licenses granted in Section 2.1 with respect to any Contribution
become effective for each Contribution on the date the Contributor first
distributes such Contribution.

2.3. Limitations on Grant Scope

The licenses granted in this Section 2 are the only rights granted under
this License. No additional rights or licenses will be implied from the
distribution or licensing of Covered Software under this License.
Notwithstanding Section 2.1(b) above, no patent license is granted by a
Contributor:

(a) for any code that a Contributor has removed from Covered Software;
    or

(b) for infringements caused by: (i) Your and any other third party's
    modifications of Covered Software, or (ii) the combination of its
    Contributions with other software (except as part of its Contributor
    Version); or

(c) under Patent Claims infringed by Covered Software in the absence of
    its Contributions.

This License does not grant any rights in the trademarks, service marks,
or logos of any Contributor (except as may be necessary to comply with
the notice requirements in Section 3.4).

2.4. Subsequent Licenses

No Contributor makes additional grants as a result of Your choice to
distribute the Covered Software under a subsequent version of this
License (see Section 10.2) or under the terms of a Secondary License (if
permitted under the terms of Section 3.3).

2.5. Representation

Each Contributor represents that the Contributor believes its
Contributions are its original creation(s) or it has sufficient rights
to grant the rights to its Contributions conveyed by this License.

2.6. Fair Use

This License is not intended to limit any rights You have under
applicable copyright doctrines of fair use, fair dealing, or other
equivalents.

2.7. Conditions

Sections 3.1, 3.2, 3.3, and 3.4 are conditions of the licenses granted
in Section 2.1.

3. Responsibilities
-------------------

3.1. Distribution of Source Form

All distribution of Covered Software in Source Code Form, including any
Modifications that You create or to which You contribute, must be under
the terms of this License. You must inform recipients that the Source
Code Form of the Covered Software is governed by the terms of this
License, and how they can obtain a copy of this License. You may not
attempt to alter or restrict the recipients' rights in the Source Code
Form.

3.2. Distribution of Executable Form

If You distribute Covered Software in Executable Form then:

(a) such Covered Software must also be made available in Source Code
    Form, as described in Section 3.1, and You must inform recipients of
    the Executable Form how they can obtain a copy of such Source Code
    Form by reasonable means in a timely manner, at a charge no more
    than the cost of distribution to the recipient; and

(b) You may distribute such Executable Form under the terms of this
    License, or sublicense it under different terms, provided that the
    license for the Executable Form does not attempt to limit or alter
    the recipients' rights in the Source Code Form under this License.

3.3. Distribution of a Larger Work

You may create and distribute a Larger Work under terms of Your choice,
provided that You also comply with the requirements of this License for
the Covered Software. If the Larger Work is a combination of Covered
Software with a work governed by one or more Secondary Licenses, and the
Covered Software is not Incompatible With Secondary Licenses, this
License permits You to additionally distribute such Covered Software
under the terms of such Secondary License(s), so that the recipient of
the Larger Work may, at their option, further distribute the Covered
Software under the terms of either this License or such Secondary
License(s).

3.4. Notices

You may not remove or alter the substance of any license notices
(including copyright notices, patent notices, disclaimers of warranty,
or limitations of liability) contained within the Source Code Form of
the Covered Software, except that You may alter any license notices to
the extent required to remedy known factual inaccuracies.

3.5. Application of Additional Terms

You may choose to offer, and to charge a fee for, warranty, support,
indemnity or liability obligations to one or more recipients of Covered
Software. However, You may do so only on Your own behalf, and not on
behalf of any Contributor. You must make it absolutely clear that any
such warranty, support, indemnity, or liability obligation is offered by
You alone, and You hereby agree to indemnify every Contributor for any
liability incurred by such Contributor as a result of warranty, support,
indemnity or liability terms You offer. You may include additional
disclaimers of warranty and limitations of liability specific to any
jurisdiction.

4. Inability to Comply Due to Statute or Regulation
---------------------------------------------------

If it is impossible for You to comply with any of the terms of this
License with respect to some or all of the Covered Software due to
statute, judicial order, or regulation then You must: (a) comply with
the terms of this License to the maximum extent possible; and (b)
describe the limitations and the code they affect. Such description must
be placed in a text file included with all distributions of the Covered
Software under this License. Except to the extent prohibited by statute
or regulation, such description must be sufficiently detailed for a
recipient of ordinary skill to be able to understand it.

5. Termination
--------------

5.1. The rights granted under this License will terminate automatically
if You fail to comply with any of its terms. However, if You become
compliant, then the rights granted under this License from a particular
Contributor are reinstated (a) provisionally, unless and until such
Contributor explicitly and finally terminates Your grants, and (b) on an
ongoing basis, if such Contributor fails to notify You of the
non-compliance by some reasonable means prior to 60 days after You have
come back into compliance. Moreover, Your grants from a particular
Contributor are reinstated on an ongoing basis if such Contributor
notifies You of the non-compliance by some reasonable means, this is the
first time You have received notice of non-compliance with this License
from such Contributor, and You become compliant prior to 30 days after
Your receipt of the notice.

5.2. If You initiate litigation against any entity by asserting a patent
infringement claim (excluding declaratory judgment actions,
counter-claims, and cross-claims) alleging that a Contributor Version
directly or indirectly infringes any patent, then the rights granted to
You by any and all Contributors for the Covered Software under Section
2.1 of this License shall terminate.

5.3. In the event of termination under Sections 5.1 or 5.2 above, all
end user license agreements (excluding distributors and resellers) which
have been validly granted by You or Your distributors under this License
prior to termination shall survive termination.

************************************************************************
*                                                                      *
*  6. Disclaimer of Warranty                                           *
*  -------------------------                                           *
*                                                                      *
*  Covered Software is provided under this License on an "as is"       *
*  basis, without warranty of any kind, either expressed, implied, or  *
*  statutory, including, without limitation, warranties that the       *
*  Covered Software is free of defects, merchantable, fit for a        *
*  particular purpose or non-infringing. The entire risk as to the     *
*  quality and performance of the Covered Software is with You.        *
*  Should any Covered Software prove defective in any respect, You     *
*  (not any Contributor) assume the cost of any necessary servicing,   *
*  repair, or correction. This disclaimer of warranty constitutes an   *
*  essential part of this License. No use of any Covered Software is   *
*  authorized under this License except under this disclaimer.         *
*                                                                      *
************************************************************************

************************************************************************
*                                                                      *
*  7. Limitation of Liability                                          *
*  --------------------------                                          *
*                                                                      *
*  Under no circumstances and under no legal theory, whether tort      *
*  (including negligence), contract, or otherwise, shall any           *
*  Contributor, or anyone who distributes Covered Software as          *
*  permitted above, be liable to You for any direct, indirect,         *
*  special, incidental, or consequential damages of any character      *
*  including, without limitation, damages for lost profits, loss of    *
*  goodwill, work stoppage, computer failure or malfunction, or any    *
*  and all other commercial damages or losses, even if such party      *
*  shall have been informed of the possibility of such damages. This   *
*  limitation of liability shall not apply to liability for death or   *
*  personal injury resulting from such party's negligence to the       *
*  extent applicable law prohibits such limitation. Some               *
*  jurisdictions do not allow the exclusion or limitation of           *
*  incidental or consequential damages, so this exclusion and          *
*  limitation may not apply to You.                                    *
*                                                                      *
************************************************************************

8. Litigation
-------------

Any litigation relating to this License may be brought only in the
courts of a jurisdiction where the defendant maintains its principal
place of business and such litigation shall be governed by laws of that
jurisdiction, without reference to its conflict-of-law provisions.
Nothing in this Section shall prevent a party's ability to bring
cross-claims or counter-claims.

9. Miscellaneous
----------------

This License represents the complete agreement concerning the subject
matter hereof. If any provision of this License is held to be
unenforceable, such provision shall be reformed only to the extent
necessary to make it enforceable. Any law or regulation which provides
that the language of a contract shall be construed against the drafter
shall not be used to construe this License against a Contributor.

10. Versions of the License
---------------------------

10.1. New Versions

Mozilla Foundation is the license steward. Except as provided in Section
10.3, no one other than the license steward has the right to modify or
publish new versions of this License. Each version will be given a
distinguishing version number.

10.2. Effect of New Versions

You may distribute the Covered Software under the terms of the version
of the License under which You originally received the Covered Software,
or under the terms of any subsequent version published by the license
steward.

10.3. Modified Versions

If you create software not governed by this License, and you want to
create a new license for such software, you may create and use a
modified version of this License if you rename the license and remove
any references to the name of the license steward (except to note that
such modified license differs from this License).

10.4. Distributing Source Code Form that is Incompatible With Secondary
Licenses

If You choose to distribute Source Code Form that is Incompatible With
Secondary Licenses under the terms of this version of the License, the
notice described in Exhibit B of this License must be attached.

Exhibit A - Source Code Form License Notice
-------------------------------------------

  This Source Code Form is subject to the terms of the Mozilla Public
  License, v. 2.0. If a copy of the MPL was not distributed with this
  file, You can obtain one at https://mozilla.org/MPL/2.0/.

If it is not possible or desirable to put the notice in a particular
file, then You may include the notice in a location (such as a LICENSE
file in a relevant directory) where a recipient would be likely to look
for such a notice.

You may add additional accurate notices of copyright ownership.

Exhibit B - "Incompatible With Secondary Licenses" Notice
---------------------------------------------------------

  This Source Code Form is "Incompatible With Secondary Licenses", as
  defined by the Mozilla Public License, v. 2.0.
```
