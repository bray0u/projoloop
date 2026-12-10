import type { ReactNode, Ref } from 'react';
import { useSlab } from './slab';

export interface ChoiceCard {
  sampleClass?: string;
  sample: ReactNode;
  name: string;
  about: string;
}

export interface ChoiceCardsProps<Choice extends string> {
  name: string;
  labelledBy: string;
  choices: readonly Choice[];
  chosen: Choice | undefined;
  onChoose: (choice: Choice) => void;
  card: (choice: Choice) => ChoiceCard;
  chosenRef?: Ref<HTMLInputElement>;
}

export function ChoiceCards<Choice extends string>({
  name,
  labelledBy,
  choices,
  chosen,
  onChoose,
  card,
  chosenRef,
}: ChoiceCardsProps<Choice>) {
  const slab = useSlab<HTMLDivElement>(choices.length);
  return (
    <div
      ref={slab.ref}
      className="theme-cards slab"
      role="radiogroup"
      aria-labelledby={labelledBy}
    >
      {choices.map((choice, index) => {
        const shown = card(choice);
        const sample = ['theme-sample', shown.sampleClass]
          .filter(Boolean)
          .join(' ');
        return (
          <label
            key={choice}
            className={`theme-card slab-part ${slab.edges(index)}`}
          >
            <span className={sample} aria-hidden>
              {shown.sample}
            </span>
            <span className="theme-name">
              <input
                ref={choice === chosen ? chosenRef : undefined}
                type="radio"
                name={name}
                checked={choice === chosen}
                aria-labelledby={`${name}-${choice}`}
                aria-describedby={`${name}-about-${choice}`}
                onChange={() => {
                  onChoose(choice);
                }}
              />
              <span id={`${name}-${choice}`}>{shown.name}</span>
            </span>
            <span id={`${name}-about-${choice}`} className="theme-about">
              {shown.about}
            </span>
          </label>
        );
      })}
    </div>
  );
}
