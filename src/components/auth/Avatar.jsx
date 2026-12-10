export default function Avatar({ profile, size = 'sm' }) {
  const dims =
    size === 'lg'
      ? 'h-20 w-20 text-3xl mx-auto'
      : size === 'xs'
        ? 'h-6 w-6 text-[11px] shrink-0'
        : 'h-9 w-9 text-sm';
  const initial = (profile?.username?.[0] ?? '?').toUpperCase();
  return profile?.photoURL ? (
    <img
      src={profile.photoURL}
      alt=""
      referrerPolicy="no-referrer"
      className={`${dims} rounded-full object-cover ring-2 ring-blood-500/70`}
    />
  ) : (
    <span
      className={`${dims} grid place-items-center rounded-full bg-gradient-to-br from-blood-500 to-blood-700 font-black text-white ring-2 ring-white/10`}
    >
      {initial}
    </span>
  );
}
