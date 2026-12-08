import { ProfileFrame } from './profile-frame';

const BLOCKS = ['h-5 w-2/5', 'h-14', 'h-14', 'h-14', 'h-14 w-[70%]'];

/** Perfil while it loads (Design, "Cargando"). */
export default function ProfileLoading() {
  return (
    <ProfileFrame>
      <div className="md:rounded-2xl md:border md:border-border md:bg-card md:p-5">
        <div aria-busy="true" aria-label="Cargando su perfil" className="flex flex-col gap-3.5">
          {BLOCKS.map((block, index) => (
            <div key={index} className={`animate-pulse rounded-lg bg-muted motion-reduce:animate-none ${block}`} />
          ))}
        </div>
      </div>
    </ProfileFrame>
  );
}
