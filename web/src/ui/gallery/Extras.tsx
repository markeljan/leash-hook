import { ButtonMatrix, CardMatrix, ChipMatrix, ChoiceMatrix, FieldMatrix } from './ExtrasControls';
import { FigureMatrix, ListMatrix, NoticeMatrix, RangeTrackMatrix, StepMatrix } from './ExtrasData';
import { OptionsMatrix } from './ExtrasOptions';
import { ArtMatrix, BrandMatrix, DialogMatrix, LayoutMatrix, ToastMatrix } from './ExtrasOverlays';

/** Everything the design system board does not draw: every remaining variant and state. */
export function Extras() {
  return (
    <>
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 pt-6">
        <h2 className="font-display text-figure">Every variant and state</h2>
        <span className="font-mono text-caption text-ink-3">
          Beyond the board: what the screens use
        </span>
      </div>
      <ButtonMatrix />
      <ChipMatrix />
      <CardMatrix />
      <FieldMatrix />
      <ChoiceMatrix />
      <FigureMatrix />
      <RangeTrackMatrix />
      <NoticeMatrix />
      <DialogMatrix />
      <ToastMatrix />
      <StepMatrix />
      <ListMatrix />
      <BrandMatrix />
      <LayoutMatrix />
      <ArtMatrix />
      <OptionsMatrix />
    </>
  );
}
