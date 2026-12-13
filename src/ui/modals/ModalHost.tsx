import { useApp } from '../../store/appStore';
import { BriefModal, ChallengesModal, ResultModal } from './ChallengeModals';
import { HelpModal } from './HelpModal';
import { ShareModal } from './ShareModal';
import { StressModal } from './StressModal';
import { TemplatesModal } from './TemplatesModal';
import { WelcomeModal } from './WelcomeModal';

export function ModalHost() {
  const modal = useApp((s) => s.modal);
  switch (modal) {
    case 'welcome':
      return <WelcomeModal />;
    case 'challenges':
      return <ChallengesModal />;
    case 'brief':
      return <BriefModal />;
    case 'result':
      return <ResultModal />;
    case 'templates':
      return <TemplatesModal />;
    case 'stress':
      return <StressModal />;
    case 'share':
      return <ShareModal />;
    case 'shortcuts':
      return <HelpModal />;
    default:
      return null;
  }
}
