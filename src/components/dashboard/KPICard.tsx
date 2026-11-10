import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { cn } from '@/lib/utils';
import { TrendingUp, TrendingDown, Minus } from 'lucide-react';
import { InfoTooltip } from '@/components/ui/InfoTooltip';

interface KPICardProps {
  title: string;
  value: string;
  /** Nicht mehr verwendet – früher für eine hochzählende Animation. */
  rawValue?: number;
  /** Nicht mehr verwendet – siehe rawValue. */
  formatValue?: (v: number) => string;
  delta?: number;
  /**
   * Invertiert die Delta-Farblogik: Bei Ausgaben ist ein sinkender Wert positiv (grün)
   * und ein steigender Wert negativ (rot).
   */
  invertDelta?: boolean;
  /** Nicht mehr angezeigt: Ein Symbol je Karte sagte nichts, was der Titel nicht schon sagt. */
  icon?: React.ReactNode;
  tooltip?: string;
  loading?: boolean;
  onClick?: () => void;
}

export function KPICard({ title, value, delta, invertDelta, tooltip, loading, onClick }: KPICardProps) {
  const displayValue = value;
  // Bei Ausgaben ist weniger gut, bei Einnahmen mehr.
  const good = delta !== undefined && (invertDelta ? delta < 0 : delta > 0);
  const bad = delta !== undefined && (invertDelta ? delta > 0 : delta < 0);

  if (loading) {
    return (
      <Card className="h-full flex flex-col">
        <CardHeader className="pb-1">
          <Skeleton className="h-4 w-28" />
        </CardHeader>
        <CardContent className="flex-1 flex flex-col justify-end">
          <Skeleton className="h-8 w-24 mb-2" />
          <Skeleton className="h-3 w-32" />
        </CardContent>
      </Card>
    );
  }
  return (
    <Card
      className={cn('h-full flex flex-col gap-1', onClick && 'cursor-pointer hover:bg-muted/40 transition-colors')}
      onClick={onClick}
    >
      <CardHeader>
        <CardTitle className="flex items-center gap-1 text-[13px] font-medium text-muted-foreground">
          {title}
          {tooltip && <InfoTooltip text={tooltip} side="top" />}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex-1 flex flex-col">
        <div data-numeric className="text-[26px] leading-8 font-semibold tracking-tight">{displayValue}</div>
        {delta !== undefined && (
          <div className={cn('mt-1 flex items-center gap-1 text-xs',
            good ? 'text-positive' : bad ? 'text-destructive' : 'text-muted-foreground',
          )}>
            {delta > 0 ? <TrendingUp className="h-3 w-3" /> : delta < 0 ? <TrendingDown className="h-3 w-3" /> : <Minus className="h-3 w-3" />}
            <span>
              {delta === 0
                ? 'wie in der Vorperiode'
                : `${delta > 0 ? '+' : '−'}${Math.abs(delta).toLocaleString('de-DE', { maximumFractionDigits: 1 })} % zur Vorperiode`}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
