import { t } from '@lingui/core/macro';
import { cn } from '@aiostreams/ui/core/styling';
import { goBackInApp } from '@/lib/paths';
import { slideBack } from '@/lib/hosts/shell/back-slide';
import { DetailBackButton } from './detail-back-button';

export function BackButton({
  fallback,
  className,
}: {
  fallback: string;
  className?: string;
}) {
  return (
    <div data-ui="back-button" className={cn('flex-none',className)}>
      <DetailBackButton label={t`Back`} onClick={()=>{if(!slideBack())goBackInApp(fallback);}}/>
    </div>
  );
}
