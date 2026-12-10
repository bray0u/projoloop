import stylelint from 'stylelint';
import { describe, expect, it } from 'vitest';
import plugin, {
  kitLook,
  ownClasses,
  ownTags,
  subjectOwners,
  type Sheets,
} from './plugin.mjs';

const sheets: Sheets = {
  kit: new Set(['btn', 'panel', 'grip', 'on', 'tab-panel']),
  owners: new Map([
    ['entry', ['media.css', 'playlist.css']],
    ['dragging', ['layers.css', 'masks.css']],
    ['beat-dots', ['beat-bar.css']],
  ]),
  states: new Set(['on', 'dragging']),
  allow: {},
  views: {},
};

describe('the style lint: a bare tag', () => {
  it('refuses a tag that no class of the view holds', () => {
    expect(ownTags('.panel ul', sheets)).toContain('ul');
    expect(ownTags('button.grip', sheets)).toContain('button');
    expect(ownTags('h2', sheets)).toContain('h2');
  });

  it('takes a tag under a class of the view, or with one', () => {
    expect(ownTags('.beat-dots span', sheets)).toBeUndefined();
    expect(ownTags('input.painted::-webkit-slider-thumb', sheets)).toBe(
      undefined,
    );
    expect(ownTags('.beat-dots > span:first-child', sheets)).toBeUndefined();
  });

  it('does not take a state word or a negated class for the view’s class', () => {
    expect(ownTags('.on span', sheets)).toContain('span');
    expect(ownTags('.panel li:where(:not(.mine))', sheets)).toContain('li');
  });

  it('takes a selector with no tag, and the tags of text and drawings', () => {
    expect(ownTags('.panel > .btn', sheets)).toBeUndefined();
    expect(ownTags('.panel svg path', sheets)).toBeUndefined();
    expect(ownTags('.panel strong', sheets)).toBeUndefined();
  });

  it('takes an allowed selector', () => {
    const allowing = { ...sheets, allow: { '.panel ul': 'one list' } };
    expect(ownTags('.panel ul', allowing)).toBeUndefined();
    expect(ownTags('.panel ol', allowing)).toContain('ol');
  });
});

describe('the style lint: a kit look in a view', () => {
  it('refuses a look set on a kit part, alone or with the view’s class', () => {
    expect(kitLook('.side .btn', ['padding'], sheets)).toContain('.btn');
    expect(kitLook('.btn.beat-control', ['color'], sheets)).toContain('.btn');
    expect(kitLook('.side .btn', ['margin', 'gap'], sheets)).toContain('(gap)');
  });

  it('takes a kit part that is only placed', () => {
    expect(
      kitLook('.side .btn', ['margin-top', 'grid-area', 'width'], sheets),
    ).toBeUndefined();
  });

  it('reads the subject only: a parent or a negated class is not styled', () => {
    expect(kitLook('.panel .mine', ['color'], sheets)).toBeUndefined();
    expect(kitLook('.side > :not(.btn)', ['color'], sheets)).toBeUndefined();
    expect(
      kitLook('.mine:has(> .tab-panel)', ['display'], sheets),
    ).toBeUndefined();
  });

  it('takes a state word under a class of the view, never alone', () => {
    expect(kitLook('.beat-dots span.on', ['color'], sheets)).toBeUndefined();
    expect(kitLook('.mine.on', ['color'], sheets)).toBeUndefined();
    expect(kitLook('.on', ['color'], sheets)).toContain('.on');
    expect(kitLook('.btn.on', ['color'], sheets)).toContain('.btn');
  });

  it('takes an allowed selector', () => {
    const allowing = { ...sheets, allow: { '.btn.beat-control': 'one-off' } };
    expect(kitLook('.btn.beat-control', ['color'], allowing)).toBeUndefined();
  });
});

describe('the style lint: a class styled in two view sheets', () => {
  it('refuses it in every sheet but the first', () => {
    expect(ownClasses('.entry', ['color'], 'playlist.css', sheets)).toContain(
      '.entry is styled in media.css too',
    );
    expect(
      ownClasses('.entry', ['color'], 'media.css', sheets),
    ).toBeUndefined();
  });

  it('reads the subject only', () => {
    expect(
      ownClasses('.entry .mine', ['color'], 'playlist.css', sheets),
    ).toBeUndefined();
  });

  it('takes a state word under a class of the view, never alone', () => {
    expect(
      ownClasses('.mask.dragging', ['color'], 'masks.css', sheets),
    ).toBeUndefined();
    expect(ownClasses('.dragging', ['color'], 'masks.css', sheets)).toContain(
      '.dragging',
    );
  });

  it('takes a kit class and an allowed selector', () => {
    expect(
      ownClasses('.btn', ['color'], 'playlist.css', sheets),
    ).toBeUndefined();
    const allowing = { ...sheets, allow: { '.entry': 'shared on purpose' } };
    expect(
      ownClasses('.entry', ['color'], 'playlist.css', allowing),
    ).toBeUndefined();
  });
});

describe('the style lint: who styles a class', () => {
  it('names the sheets whose rules have the class as their subject', () => {
    const owners = subjectOwners([
      { name: 'a.css', css: '.one { color: red } .two .one:hover, .three {}' },
      {
        name: 'b.css',
        css: '/* .four */ .one .two { } @media (x) { .one {} }',
      },
      {
        name: 'c.css',
        css: '@keyframes k { from { top: 0 } } .x:not(.one) {}',
      },
    ]);
    expect(owners.get('one')).toEqual(['a.css', 'b.css']);
    expect(owners.get('two')).toEqual(['b.css']);
    expect(owners.get('three')).toEqual(['a.css']);
    expect(owners.get('x')).toEqual(['c.css']);
    expect(owners.has('four')).toBe(false);
  });
});

describe('the style lint: the allow list', () => {
  const allowing = {
    ...sheets,
    allow: { '.beat-control': 'the beat readout, a one-off face' },
  };

  it('takes every rule whose subject holds an allowed class', () => {
    expect(kitLook('.btn.beat-control', ['color'], allowing)).toBeUndefined();
    expect(
      kitLook('.bar > .btn.beat-control:hover', ['color'], allowing),
    ).toBeUndefined();
    expect(ownTags('.x button.beat-control', allowing)).toBeUndefined();
  });

  it('does not take a rule that only sits under the allowed class', () => {
    expect(kitLook('.beat-control .btn', ['color'], allowing)).toContain(
      '.btn',
    );
    expect(kitLook('.btn.beat-controls', ['color'], allowing)).toContain(
      '.btn',
    );
  });
});

describe('the style lint: one view in several sheets, and placing', () => {
  const scene = {
    ...sheets,
    owners: new Map([['layers-stack', ['layers.css', 'scene-view.css']]]),
    views: { 'layers.css': 'scene', 'scene-view.css': 'scene' },
  };

  it('takes a class styled in two sheets of one view', () => {
    expect(
      ownClasses('.layers-stack', ['display'], 'scene-view.css', scene),
    ).toBeUndefined();
  });

  it('still refuses it in a sheet of another view', () => {
    const three = {
      ...scene,
      owners: new Map([
        ['layers-stack', ['layers.css', 'run.css', 'scene-view.css']],
      ]),
    };
    expect(
      ownClasses('.layers-stack', ['display'], 'run.css', three),
    ).toContain('styled in layers.css too');
    expect(
      ownClasses('.layers-stack', ['display'], 'scene-view.css', three),
    ).toBeUndefined();
  });

  it('takes a rule that only places another view’s part', () => {
    expect(
      ownClasses(
        '.side > .entry',
        ['margin', 'grid-area'],
        'playlist.css',
        sheets,
      ),
    ).toBeUndefined();
    expect(
      ownClasses('.side > .entry', ['margin', 'color'], 'playlist.css', sheets),
    ).toContain('.entry');
  });
});

describe('the style lint, run by stylelint on a view sheet', () => {
  const lint = async (code: string, options: object) => {
    const { results } = await stylelint.lint({
      code,
      codeFilename: 'src/renderer/styles/views/mine.css',
      config: {
        plugins: plugin,
        rules: {
          'projoloop/own-tags': [true, options],
          'projoloop/kit-look': [true, options],
          'projoloop/own-classes': [true, options],
        },
      },
    });
    return results.flatMap(({ warnings }) =>
      warnings.map(({ rule, text }) => `${rule}: ${text}`),
    );
  };

  it('reports a bare tag and a kit part’s changed look, by rule', async () => {
    const found = await lint('h2 { margin: 0 }\n.mine .btn { color: red }', {});
    expect(found).toHaveLength(2);
    expect(found[0]).toContain('projoloop/own-tags: "h2"');
    expect(found[1]).toContain('projoloop/kit-look: ".mine .btn"');
  });

  it('takes what the options allow, and keyframes', async () => {
    expect(
      await lint(
        '.mine .btn { color: red }\n.mine.on { color: red }\n@keyframes spin { to { rotate: 1turn } }',
        { allow: { '.mine .btn': 'a one-off' }, states: ['on'] },
      ),
    ).toEqual([]);
  });

  it('reports nothing when a rule is off', async () => {
    const { results } = await stylelint.lint({
      code: 'h2 { margin: 0 }',
      config: { plugins: plugin, rules: { 'projoloop/own-tags': null } },
    });
    expect(results.flatMap(({ warnings }) => warnings)).toEqual([]);
  });
});
