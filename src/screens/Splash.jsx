import { useTheme } from '../lib/themes';

export default function Splash() {
  const { logoSrc } = useTheme();
  return (
    <div className="grid min-h-dvh place-items-center">
      <img
        src={logoSrc}
        alt="War TCG"
        className="h-20 w-20 animate-pulse object-contain drop-shadow-[0_8px_30px_color-mix(in_srgb,var(--color-blood-500)_55%,transparent)]"
      />
    </div>
  );
}
