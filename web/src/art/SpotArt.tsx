// Spot illustrations, pasted from the approved artboards (Brand.dc.html, and the cropped versions
// from States.dc.html). Only the attribute names were converted to JSX. SVG art carries its own
// brand colours: ink #10131A, lime #C8F03C, lime-soft #F0FBC9, warning #9A5B00, warning-soft #FFF2D4.
import type { ArtProps } from './HeroArt';

export interface SpotArtProps extends ArtProps {
  /**
   * Accessible name. Without it the art is decorative (aria-hidden), which is right next to a
   * heading that already says the same thing.
   */
  title?: string;
}

export interface CroppableSpotArtProps extends SpotArtProps {
  /** The 200 x 110 crop used in empty and error states. Default: the full 200 x 150 drawing. */
  cropped?: boolean;
}

const BLOCK = 'block h-auto w-full';

/** No wallet connected: a handle ring with a loose line that is not attached to anything. */
export function SpotNoWallet({ title, className, ...rest }: SpotArtProps) {
  return (
    <svg
      viewBox="0 0 200 150"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className ?? BLOCK}
      {...rest}
    >
      <circle cx="62" cy="76" r="46" fill="#C8F03C" />
      <circle cx="62" cy="76" r="20" fill="none" stroke="var(--color-ink)" strokeWidth="5" />
      <path
        d="M82 76C104 44 116 112 140 84S166 62 170 82"
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <circle
        cx="174"
        cy="92"
        r="7"
        fill="var(--color-surface)"
        stroke="var(--color-ink)"
        strokeWidth="3"
      />
    </svg>
  );
}

/** No positions yet: an empty dashed range band with a plus sign. */
export function SpotNoPositions({
  cropped = false,
  title,
  className,
  ...rest
}: CroppableSpotArtProps) {
  if (cropped) {
    return (
      <svg
        viewBox="0 0 200 110"
        role={title ? 'img' : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
        className={className ?? BLOCK}
        {...rest}
      >
        <rect
          x="24"
          y="26"
          width="152"
          height="58"
          rx="14"
          fill="var(--color-lime-soft)"
          stroke="var(--color-ink)"
          strokeWidth="3"
          strokeDasharray="7 7"
        />
        <circle cx="100" cy="55" r="17" fill="#C8F03C" stroke="var(--color-ink)" strokeWidth="3" />
        <path
          d="M100 47v16M92 55h16"
          stroke="var(--color-ink)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 200 150"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className ?? BLOCK}
      {...rest}
    >
      <rect
        x="24"
        y="46"
        width="152"
        height="58"
        rx="14"
        fill="var(--color-lime-soft)"
        stroke="var(--color-ink)"
        strokeWidth="3"
        strokeDasharray="7 7"
      />
      <circle cx="100" cy="75" r="17" fill="#C8F03C" stroke="var(--color-ink)" strokeWidth="3" />
      <path
        d="M100 67v16M92 75h16"
        stroke="var(--color-ink)"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}

/** Cannot reach the network: a line snapped in the middle. */
export function SpotOffline({ cropped = false, title, className, ...rest }: CroppableSpotArtProps) {
  if (cropped) {
    return (
      <svg
        viewBox="0 0 200 110"
        role={title ? 'img' : undefined}
        aria-label={title}
        aria-hidden={title ? undefined : true}
        className={className ?? BLOCK}
        {...rest}
      >
        <circle cx="100" cy="55" r="34" fill="var(--color-warning-soft)" />
        <path
          d="M18 60C44 26 66 88 88 58"
          fill="none"
          stroke="var(--color-ink)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M114 50C134 24 158 84 182 52"
          fill="none"
          stroke="var(--color-ink)"
          strokeWidth="4"
          strokeLinecap="round"
        />
        <path
          d="M97 38l-3-9M105 40l5-8M100 74l1 9"
          stroke="var(--color-warning)"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg
      viewBox="0 0 200 150"
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
      className={className ?? BLOCK}
      {...rest}
    >
      <circle cx="100" cy="75" r="34" fill="var(--color-warning-soft)" />
      <path
        d="M18 80C44 46 66 108 88 78"
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M114 70C134 44 158 104 182 72"
        fill="none"
        stroke="var(--color-ink)"
        strokeWidth="4"
        strokeLinecap="round"
      />
      <path
        d="M97 58l-3-9M105 60l5-8M100 94l1 9"
        stroke="var(--color-warning)"
        strokeWidth="3"
        strokeLinecap="round"
      />
    </svg>
  );
}
