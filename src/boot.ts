// Startup: pick the design to show (shared link, embed, autosave or default) and
// keep the user's work saved as they edit.
import { isEmbed, readHashDesign } from './lib/share';
import { load, save } from './lib/storage';
import { controller } from './sim/controller';
import { useApp } from './store/appStore';
import { useDesign } from './store/designStore';

let booted = false;

export function boot(): void {
  if (booted) return;
  booted = true;
  const embed = isEmbed();
  const shared = readHashDesign();
  useApp.setState({ embed });

  if (embed) {
    controller.openSandbox(shared ?? undefined);
    controller.play();
    return;
  }

  controller.openSandbox();
  if (shared) {
    // Load on top of the user's own sandbox so Ctrl+Z brings it back.
    useDesign.getState().loadDesign(shared);
    controller.reset();
    history.replaceState(null, '', location.pathname + location.search);
    useApp.getState().toast(`Opened the shared design “${shared.name}”. Press Space to run it.`, 'success');
  } else if (!load('visited', false)) {
    useApp.getState().openModal('welcome');
  }
  save('visited', true);
  startAutosave();
}

function startAutosave(): void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const flush = () => {
    timer = undefined;
    const { mode, challengeId } = useApp.getState();
    const d = useDesign.getState().getDesign();
    if (mode === 'sandbox') save('sandbox', d);
    else if (challengeId) save(`challenge:${challengeId}`, d);
  };
  useDesign.subscribe((s, prev) => {
    if (s.saveVersion === prev.saveVersion) return;
    clearTimeout(timer);
    timer = setTimeout(flush, 400);
  });
  window.addEventListener('pagehide', () => {
    if (timer) {
      clearTimeout(timer);
      flush();
    }
  });
}
