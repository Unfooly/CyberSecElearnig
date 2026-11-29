// Ładowanie kursu (B-190): strona robi kilka żądań do API przed pierwszym obrazem odtwarzacza - bez tego kliknięcie „Zacznij sprawę”
// nic nie pokazywało. Ciemne tło jak ekran startu modułu (#23232A), żeby wejście do sprawy nie mrugało jasnym ekranem.
export default function CourseLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center bg-[#23232A] text-[#B9B9B3]" aria-busy="true">
      <p role="status" className="flex items-center gap-3 text-sm font-semibold">
        <span className="h-5 w-5 rounded-full border-2 border-[#B8AEFF] border-t-transparent motion-safe:animate-spin" aria-hidden="true" />
        Otwieranie sprawy…
      </p>
    </div>
  );
}
