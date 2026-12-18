const BLOCKS = ['h-9 w-3/5', 'h-14', 'h-80'];

export default function ChurchDetailsLoading() {
  return (
    <main className="mx-auto flex max-w-[860px] flex-col gap-4 px-4 pt-4 md:px-8 md:pt-7">
      <div aria-busy="true" aria-label="Cargando los datos de la iglesia" className="flex flex-col gap-3.5">
        {BLOCKS.map((block) => (
          <div key={block} className={`animate-pulse rounded-lg bg-muted motion-reduce:animate-none ${block}`} />
        ))}
      </div>
    </main>
  );
}
