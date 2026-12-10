// window.Projoloop. Needs React 19 as window.React and window.ReactDOM.
// Types are documentation; they are copied by hand from src/renderer/ui.
import type * as React from 'react';

export type CommitResult = { ok: true } | { ok: false; reasons: string[]; blocked?: true };
export interface NumberRange { min: number; max: number }
export interface FieldFormat<Value> { format(value: Value): string; parse(text: string): Value | undefined }
/** A number shown multiplied by `scale`: 1 for the saved unit, 100 for a saved fraction shown in percent. */
export function numberFormat(scale: number, whole?: boolean): FieldFormat<number>;
/** Encoded sRGB components (0 to 1) as `#RRGGBB`. */
export const hexColorFormat: FieldFormat<[number, number, number]>;
/** A name: shown as is; typed text is trimmed and must not be empty. */
export const nameFormat: FieldFormat<string>;

export type ButtonTone = 'primary' | 'normal' | 'quiet' | 'link' | 'danger';
export type ButtonRecess = 'lone' | 'row' | 'none';
export interface ButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type'> {
  tone?: ButtonTone;
  /** Its recess; left out, a raised button draws its own. */ recess?: ButtonRecess;
  /** `tabline`: 28 px. */ size?: 'large' | 'tabline';
  ref?: React.Ref<HTMLButtonElement>;
}
/** A button of the kit. It never submits a form. In a recess, the button is the recess and its content is on the raised face inside: a press anywhere in the recess counts. */
export function Button(props: ButtonProps): React.JSX.Element;
/** The rows of a panel: a raised button in them is the small size. */
export function RowButtons(props: { children: React.ReactNode }): React.JSX.Element;
/** Out of the rows again: a dialog opened from a row has whole buttons. */
export function WholeButtons(props: { children: React.ReactNode }): React.JSX.Element;
export interface ActionProps { label: string; /** The ID of the text saying why it is unavailable; available: undefined. */ unavailableBecause: string | undefined; onRun: () => void; /** It destroys something and asks nothing first: the first click arms it (it reads "Confirm?"), the second runs it. */ twoClick?: boolean }
/** A direct action. An unavailable one stays focusable and says why, so focus never drops when an action becomes unavailable; pressing it does nothing. */
export function Action(props: ActionProps): React.JSX.Element;

export interface AddButtonProps extends Omit<ButtonProps, 'tone' | 'recess'> { under?: boolean }
export function AddButton(props: AddButtonProps): React.JSX.Element;

export interface GroupAction {
  label: string; /** Tells two actions with the same label apart. */ id?: string; /** Its sign. With one, the label is the tooltip; without, it is the word. */ icon?: React.ReactNode; /** It destroys something: shown in the danger color, and it takes two clicks (the first arms it) unless it asks first. */ danger?: boolean; /** A click opens a question that confirms it: one click is enough. */ asksFirst?: boolean;
  /** Why it can't run now; it stays in the group and says so. */ unavailable?: string; /** Its sign is lit: what it acts on is running (Pause while playing). */ lit?: boolean; /** It is a switch, and it is on: pressed in (Reassign target, open). */ pressed?: boolean; /** It just did its work: shown in the OK color (a check after Copy). */ done?: boolean; add?: boolean; words?: string;
  /** A sign before the word, named in the tooltip: the person on one of the user's presets, "Mine". */ lead?: { icon: React.ReactNode; tip: string };
  /** The pointer is over it or the focus on it: a preview shows it. */ onShow?: () => void; onRun: () => void;
}
export interface ButtonGroupProps { /** What the actions are for: "Actions for Preset 1". */ label: string; items: readonly GroupAction[]; className?: string; wraps?: boolean }
/** Actions that belong together, as one slab of buttons in a recess. It is one Tab stop: the arrows, Home, and End move inside it. */
export function ButtonGroup(props: ButtonGroupProps): React.JSX.Element;
export interface CopyButtonProps { label: string; copied: () => string | undefined; /** Why there is nothing to copy now. */ waiting?: string }
/** Copy alone, in a group of its own named `label` ("Copy the capture"). */
export function CopyButton(props: CopyButtonProps): React.JSX.Element;
/** Copy as one action of a group: it copies what `copied` gives. With nothing to copy yet, it stays and says why (`waiting`). */
export function useCopyAction(copied: () => string | undefined, waiting?: string): GroupAction;

export interface ChoiceButtonsProps<C extends string = string> {
  label: string; /** No word in front: the label only names the group. */ bare?: boolean; value: C | undefined; choices: readonly C[];
  /** What a choice shows: a word, or a sign its full name explains. */ name: (choice: C) => React.ReactNode; /** What a short name stands for: "1/2 beat" for "1/2". */ fullName?: (choice: C) => string | undefined;
  /** The ID of the text saying why it can't change; it can: undefined. */ unavailableBecause?: string; /** For one choice: the ID of the text saying why it can't be chosen. */ unavailable?: (choice: C) => string | undefined;
  /** The ID of the text saying what the chosen one means. */ describedBy?: string; onChange: (choice: C) => void;
}
/** A choice from a few, as one slab of buttons in a recess: the chosen one is pressed in; none is when the value is undefined (several things that differ). Choosing takes effect at once. It is one Tab stop, on the chosen one: the arrows, Home, and End move inside it. While unavailable, the buttons stay focusable, say why, and do nothing. */
export function ChoiceButtons<C extends string>(props: ChoiceButtonsProps<C>): React.JSX.Element;
export interface LockSwitchProps<C extends string = string> {
  label: string; locked: boolean; lockName: string; ask: string; value: C; choices: readonly C[];
  name: (choice: C) => React.ReactNode; onLock: () => void; onUnlock: (choice: C) => void; onChange: (choice: C) => void;
}
export function LockSwitch<C extends string>(props: LockSwitchProps<C>): React.JSX.Element;
export interface ChoiceCard { /** The sample's own class, after `theme-sample`. */ sampleClass?: string; sample: React.ReactNode; name: string; about: string }
export interface ChoiceCardsProps<C extends string = string> {
  /** The radios' group name; their ids start with it. */ name: string; /** The id of the heading that names the group. */ labelledBy: string; choices: readonly C[]; chosen: C | undefined;
  onChoose: (choice: C) => void; card: (choice: C) => ChoiceCard; /** Given to the chosen card's radio: the one that takes the keys first. */ chosenRef?: React.Ref<HTMLInputElement>;
}
export function ChoiceCards<C extends string>(props: ChoiceCardsProps<C>): React.JSX.Element;

export interface ValueFieldProps<Value = string> {
  label: string; value: Value; format: FieldFormat<Value>; /** Shown when the typed text is not understood or the edit is refused. */ problem: string; /** Shown inside the box, after the value: "%", "ms". */ unit?: string; /** What the box is called, when it is not its label's text. */ name?: string;
  onCommit: (value: Value) => CommitResult;
}
/** A typed value with its label: see `useValueBox`. */
export function ValueField<Value>(props: ValueFieldProps<Value>): React.JSX.Element;
export interface NumberFieldProps {
  label: string; value: number; /** The allowed values, in the saved unit. */ range: NumberRange; /** 100 shows a saved fraction in percent. */ scale?: number; /** Why a refused value was refused, when it is not the range. */ problem?: string; /** The unit shown after the number, when the label does not end with it. */ unit?: string;
  /** A slider drag passes its `gesture`: its commits are one Undo step. */ onCommit: (value: number, gesture?: object) => CommitResult;
}
export function NumberField(props: NumberFieldProps): React.JSX.Element;
export interface CheckFieldProps { label: string; checked: boolean; onChange: (checked: boolean) => void; disabled?: boolean; className?: string }
/** An on or off setting: a checkbox with its label after it. */
export function CheckField(props: CheckFieldProps): React.JSX.Element;

export interface SelectChoice { value: string; name: string; /** Shown, but can't be chosen (a display another output uses). */ disabled?: boolean; tip?: string; /** Shown before the name: a small picture. */ picture?: React.ReactNode; /** A line between it and the line above: another kind starts. */ apart?: boolean }
export interface SelectProps {
  /** The value shown; '' for the first line. */ value: string; choices: readonly SelectChoice[]; /** A line before the choices, worth '': "None", or a line that asks and can't be chosen ("Choose…"). */ first?: { name: string; disabled?: boolean };
  /** Hears the value chosen; '' for the first line. */ onChange: (value: string) => void; disabled?: boolean; /** The id a label beside the list points at. */ id?: string; /** The list's name when no label shows: a list inside a line. */ label?: string; className?: string;
  /** Opens a picker window in place of the list (the Blend picker): the box still shows the chosen line. */ picker?: () => void; /** The line under the pointer or the keyboard in the open list, for a preview; none once the list closes. */ onShow?: (value: string | undefined) => void;
}
export function Select(props: SelectProps): React.JSX.Element;
export interface PopListProps {
  anchor: { top: number; bottom: number; left: number }; label: string; value: string;
  choices: readonly SelectChoice[]; kept: string; onChoose: (value: string) => void; onClose: () => void;
  children?: React.ReactNode;
}
export function PopList(props: PopListProps): React.JSX.Element;
export interface SelectFieldProps<C extends string = string> {
  label: string; value: C; choices: readonly C[]; /** The text a choice shows. */ name: (choice: C) => string;
  onChange: (choice: C) => void; disabled?: boolean; /** The row's icon buttons, after the list. */ actions?: React.ReactNode;
}
/** A choice from a short list. Choosing takes effect at once. With icon buttons, they sit at the end of its row. */
export function SelectField<C extends string>(props: SelectFieldProps<C>): React.JSX.Element;
/** A labeled list box. The label stands beside it and names it by its id: a label around it would take the open list's lines into its name. */
export function ListField(props: Omit<SelectProps, 'id' | 'label'> & { label: string; actions?: React.ReactNode }): React.JSX.Element;
/** A labeled setting: the label on the left, its control on the right. */
export function Field(props: { label: string; children: React.ReactNode }): React.JSX.Element;

export interface SliderProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type' | 'value' | 'min' | 'max'> { value: number; min: number; max: number }
/** A slider of the kit: a sunk groove, filled up to its handle. The fill shows an amount, so a scroll position uses a plain range input instead. */
export function Slider(props: SliderProps): React.JSX.Element;

export interface NumberRowProps extends NumberFieldProps {
  whole?: boolean; /** What one move of the slider adds, when the range's own step is wrong. */ step?: number; /** A CSS background for the track, in place of the amber fill. */ track?: string; /** The color the handle is filled with, on a painted track. */ thumb?: string; /** The row's icon buttons, after the value. */ actions?: React.ReactNode; /** A sign right after the name: a playlist entry's own value. */ mark?: React.ReactNode;
  /** How the slider spreads the range, and its switch. */ curve?: { curve: 'linear' | 'log' | undefined; onChange?: (curve: 'linear' | 'log') => void };
  /** While an audio reading is dragged: the row as a place for it. */ drop?: { marked: boolean; onDragOver: (event: React.DragEvent<HTMLElement>) => void; onDrop: (event: React.DragEvent<HTMLElement>) => void };
  /** What shows under the row: its notes and its open panel. */ children?: React.ReactNode;
}
/** One number on one row: its label, a slider, the value (which can be typed), then the row's icon buttons. A slider drag is one Undo step. */
export function NumberRow(props: NumberRowProps): React.JSX.Element;
export interface SwitchRowProps { label: string; checked: boolean; onChange: (checked: boolean) => void; actions?: React.ReactNode; children?: React.ReactNode }
/** An on/off setting on one row: its label, the switch, its icon buttons. */
export function SwitchRow(props: SwitchRowProps): React.JSX.Element;
/** The rows inside share one open panel: opening one closes the other. */
export function RowPanels(props: { children: React.ReactNode }): React.JSX.Element;
/** The panel `id` under a row: whether it is open, and its switches. Outside `RowPanels`, each row keeps its own. */
export function useRowPanel(id: string): { open: boolean; show(): void; close(): void; toggle(): void };
export type LiveSource = 'timeline' | 'controller' | 'audio';
export interface RowIconProps extends Omit<ButtonProps, 'tone' | 'className'> { source: LiveSource; set: boolean }
/** A row's React, Bind or Timeline button: a mint outline once its kind is set on the setting, its glyph mint too while that kind drives the value now. Drawn inside the row, which says what drives it. */
export function RowIcon(props: RowIconProps): React.JSX.Element;
/** Gives a row's icon buttons what drives its value now. */
export const DrivingRow: React.Provider<readonly LiveSource[]>;

export interface TabProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'role' | 'tabIndex' | 'aria-selected' | 'onClick'> {
  selected: boolean; /** A press on a tab that is not the selected one. */ onSelect: () => void; children: React.ReactNode;
}
/** One tab. The Tab key stops on the selected one only. */
export const Tab: React.ForwardRefExoticComponent<TabProps & React.RefAttributes<HTMLButtonElement>>;
export function AddTab(props: { label: string } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'aria-label' | 'type' | 'className'>): React.JSX.Element;
export interface TabListProps { /** The row's name, for assistive technology. */ label: string; size: 'large' | 'small'; after?: React.ReactNode; /** The wheel over the tabs (a row that scrolls sideways). */ onWheel?: React.WheelEventHandler<HTMLDivElement>; children: React.ReactNode }
/** The row of tabs. It is one Tab stop: the arrows, Home, and End move the focus inside it, and a press (or Enter) selects. `after` stands at the end of the row, shaped by its own class: it is not a tab. */
export function TabList(props: TabListProps): React.JSX.Element;

export interface SectionProps { title: string; action?: React.ReactNode; className?: string; children: React.ReactNode }
export function Section(props: SectionProps): React.JSX.Element;
export interface PanelHeadProps { title: string; menu?: { label: string; items: readonly GroupAction[] }; id?: string; children?: React.ReactNode }
export function PanelHead(props: PanelHeadProps): React.JSX.Element;
export interface RegionHeadingProps extends React.HTMLAttributes<HTMLHeadingElement> { level?: 2 | 3 | 4 | 5; ref?: React.Ref<HTMLHeadingElement> }
export function RegionHeading(props: RegionHeadingProps): React.JSX.Element;
export interface CollapsibleProps { /** The module's name, for assistive technology. */ title: string; /** What its line shows; the title when it has nothing else to say. */ line?: React.ReactNode; open: boolean; onToggle: () => void; className?: string; /** Controls of its own on the line: never inside the line's button. */ aside?: React.ReactNode; children: React.ReactNode }
/** A module that opens and closes: one line that is always there, and its content under it while open. It never opens or closes by itself here: the owner decides. `aside` sits at the end of the line, beside its button. */
export function Collapsible(props: CollapsibleProps): React.JSX.Element;
export interface DialogProps { title: string; className: string; onClose: () => void; keepOnEscape?: () => boolean; /** A line under the title: what the dialog acts on. */ subtitle?: string; /** Whether a press on the dimmed window closes it. Not when it holds something typed or chosen that a stray press would drop. */ closeOnOutside?: boolean; /** A question or a short form: narrow, and its content is padded. */ small?: boolean; children: React.ReactNode }
/** A dialog: centered over a dimmed window, with a Close button in its head. Tab stays inside it. Escape closes it unless `keepOnEscape` says something inside needs Escape (Learn listening, for one). */
export function Dialog(props: DialogProps): React.ReactPortal;

export interface PickerCard { id: string; name: string; /** The ID of the group (family) it belongs to. */ group: string; /** One line on what it does. */ about: string; /** Its own picture, as a CSS `background`; without one, the card shows its group's picture. */ picture?: string; /** A short note on the card: what an effect keeps in memory. */ badge?: string; /** More names a search finds it by: its presets'. */ also?: readonly string[] }
export interface PickerGroup { id: string; name: string }
export interface CardPickerText { /** The search field's name: "Search effects". */ search: string; placeholder: string; /** The name of the list of groups: "Effect families". */ groups: string; all: string; /** Nothing matches the search. */ none: (query: string) => string; clear: string; /** The line at the foot. */ foot: string; /** What Enter does: "adds the first effect". */ enter: string; /** What Escape does: "closes". */ escape: string }
export interface CardPickerProps {
  cards: readonly PickerCard[]; /** The groups to list, in order. */ groups: readonly PickerGroup[]; text: CardPickerText; /** Whether each card has its group's picture on top; it has unless said. */ art?: boolean; /** The ID of the card that stands for what is set now: it is marked. */ current?: string;
  /** Draws a card's picture itself, in place of a CSS background. */ artOf?: (card: PickerCard) => React.ReactNode;
  /** None: the family list alone. */ preview?: { onShow: (id: string | undefined) => void; side: (card: PickerCard | undefined) => React.ReactNode };
  /** At the right of the search: a picker's own switches (Show presets). */ tools?: React.ReactNode;
  /** Under a card: its presets. */ below?: (card: PickerCard, room: { query: string; point: (shown: PickerCard) => void }) => React.ReactNode;
  onChoose: (id: string) => void;
}
/** Search on top, the groups on the left with how many cards each holds, a grid of cards on the right. The search field has the focus: typing filters at once, Enter adds the first card, Down goes into the cards, and Escape clears a search before it closes anything. */
export function CardPicker(props: CardPickerProps): React.JSX.Element;

export type Column = 'layers' | 'preview' | 'mapOutputs' | 'mapInspector' | 'runSide';
type Widths = Partial<Record<Column, number>>;
export interface ColumnBorderProps {
  column: Column; /** Which side of the center the column is on. */ at: 'left' | 'right';
  shown: Widths & { folded: boolean; min: Widths; max: Widths; defaults: Widths };
  onLive: (width: number) => void; /** The new width, or null for the default. */ onResize: (width: number | null) => void;
}
/** The border between a side column and the center. Dragged, it widens or narrows its column: `onLive` while the pointer moves, `onResize` when it is let go. Left and Right move it by 16 px; Home or a double-click puts the column's default width back. */
export function ColumnBorder(props: ColumnBorderProps): React.JSX.Element;

export type HintProps = React.HTMLAttributes<HTMLParagraphElement>;
export function Hint(props: HintProps): React.JSX.Element;
export type GripProps =
  | ({ label: string; tip?: string; className?: string; ref?: React.Ref<HTMLButtonElement> } & Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'type' | 'aria-label'>)
  | ({ label?: undefined; tip?: string; className?: string } & React.HTMLAttributes<HTMLSpanElement>);
export function Grip(props: GripProps): React.JSX.Element;
export interface TooltipLayerProps { delay: number }
/** The one tooltip layer of the window. `delay`: how long the pointer or the focus waits on an element before its tip shows, in milliseconds. */
export function TooltipLayer(props: TooltipLayerProps): React.JSX.Element | null;

export type Control =
  | { type: 'key'; code: string } | { type: 'note' | 'cc'; channel: number; number: number }
  | { type: 'pitch'; channel: number } | { type: 'button' | 'axis'; index: number } | { type: 'osc'; address: string };
export interface ControlGlyphProps { control: Control; /** Whether the controller has the standard game controller layout. */ standard?: boolean; connected?: boolean; size?: 'row' | 'tile' | 'bind' }
/** The picture of a control, in place of its name. The name is its label for assistive technology and its tooltip. */
export function ControlGlyph(props: ControlGlyphProps): React.JSX.Element;
/** The fills the drawn glyphs share. Mounted once, at the top of the app; it takes no room but must stay rendered for the fills to resolve. */
export function GlyphDefs(): React.JSX.Element;

// Icons: 16 × 16 signs in the current text color, no props.
type Icon = () => React.JSX.Element;
/** Add one: a plus. */
export const AddIcon: Icon, AddNextIcon: Icon, BindIcon: Icon, BookmarkIcon: Icon, CameraIcon: Icon, ClipIcon: Icon, CloseIcon: Icon,
  ConfirmIcon: Icon, CopyIcon: Icon, CostIcon: Icon, DeleteIcon: Icon, DrivenFirstIcon: Icon, DropIcon: Icon, DuplicateIcon: Icon,
  DuplicateLinkedIcon: Icon, EffectIcon: Icon, EndCutIcon: Icon, EndFadeIcon: Icon, EyeIcon: Icon, EyeOffIcon: Icon, FitIcon: Icon,
  FullscreenIcon: Icon, GradientIcon: Icon, HealthIcon: Icon, ImageIcon: Icon, InspectorIcon: Icon, LayerIcon: Icon, LinearIcon: Icon,
  LinkIcon: Icon, LoadingIcon: Icon, LockIcon: Icon, LogIcon: Icon, LoopIcon: Icon, MaskIcon: Icon, MaskAddIcon: Icon,
  MaskExcludeIcon: Icon, MaskIntersectIcon: Icon, MaskSubtractIcon: Icon, MineIcon: Icon, MissingIcon: Icon, NextIcon: Icon,
  OffIcon: Icon, PauseIcon: Icon, PickIcon: Icon, PlayIcon: Icon, PlayPauseIcon: Icon, PlaylistIcon: Icon, PresetsIcon: Icon,
  PreviousIcon: Icon, ProjectorIcon: Icon, ReactIcon: Icon, ReassignControlIcon: Icon, ReassignTargetIcon: Icon, RenameIcon: Icon,
  ResetIcon: Icon, RestartIcon: Icon, SearchIcon: Icon, SequenceIcon: Icon, SettingsIcon: Icon, ShowIcon: Icon, ShuffleIcon: Icon,
  SideColumnIcon: Icon, SkipIcon: Icon, SlidersIcon: Icon, SolidColorIcon: Icon, SortIcon: Icon, StartCrossfadeIcon: Icon,
  StartCutIcon: Icon, StartFadeIcon: Icon, StopIcon: Icon, SurfaceIcon: Icon, TimelineIcon: Icon, UnqueueIcon: Icon,
  UpdateIcon: Icon, VideoIcon: Icon, WarningIcon: Icon, ZoomOutIcon: Icon;

// Also on window.Projoloop: the kit's own helpers. They are not part of the
// contract and are left untyped.
export const COPIED_MS: number;
export const LiveSceneProvider: any, OpenList: any, RowScope: any, TwoWords: any, ValueBox: any, fillPercent: any, keepTabInside: any,
  labelUnit: any, lineStarting: any, markLeft: any, openListKey: any, placeOf: any, rangeProblem: any, shownUnit: any, sliderStep: any,
  tipPlace: any, useColumnSpace: any, useColumns: any, useValueBox: any, widthVariable: any;
