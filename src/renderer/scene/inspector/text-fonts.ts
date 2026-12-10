import type { TextFont } from '../../../domain/definitions/text';
import { text } from '../../../domain/strings';
import {
  APP_FONT_FAMILY,
  fontLabel,
  fontMissing,
  type Fonts,
} from '../../media/font-library';
import type { SelectChoice } from '../../ui/Select';

export function fontValue(font: TextFont): string {
  if (font.from === 'app') return 'app';
  return font.from === 'added'
    ? `added:${font.file}`
    : `installed:${font.family}`;
}

export function fontOf(value: string): TextFont {
  const [from, ...rest] = value.split(':');
  const name = rest.join(':');
  if (from === 'added') return { from, file: name };
  return from === 'installed' ? { from, family: name } : { from: 'app' };
}

function fontName(fonts: Fonts, font: TextFont): string {
  if (font.from === 'app') {
    return text('text.font.app', { name: APP_FONT_FAMILY });
  }
  const name = fontLabel(font);
  return fontMissing(fonts, font) ? text('text.font.missing', { name }) : name;
}

function group(fonts: Fonts, list: readonly TextFont[]): SelectChoice[] {
  return list.map((font, at) => ({
    value: fontValue(font),
    name: fontName(fonts, font),
    ...(at === 0 ? { apart: true } : {}),
  }));
}

export function fontChoices(fonts: Fonts, chosen: TextFont): SelectChoice[] {
  const added = (fonts.added ?? []).map((file): TextFont => ({
    from: 'added',
    file,
  }));
  const installed = (fonts.installed ?? []).map((family): TextFont => ({
    from: 'installed',
    family,
  }));
  const known = [...added, ...installed].map(fontValue);
  const own =
    chosen.from === 'app' || known.includes(fontValue(chosen)) ? [] : [chosen];
  return [
    { value: 'app', name: fontName(fonts, { from: 'app' }) },
    ...group(fonts, own),
    ...group(fonts, added),
    ...group(fonts, installed),
  ];
}
