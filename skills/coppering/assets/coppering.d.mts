export type CopyReport = { host: string; page: string; site: string };
export type AlarmMessage = { subject: string; text: string };
export type Store = { get(key: string): Promise<string | null>; set(key: string, value: string): Promise<unknown> };
export type SiteOptions = { siteUrl: string; otherDomains?: string[] };
export type ReceiverOptions = SiteOptions & {
  ignoreHosts?: string[];
  store?: Store;
  notify: (message: AlarmMessage, report: CopyReport) => unknown;
  dailyLimit?: number;
};

export function ownHosts(siteUrl: string, otherDomains?: string[]): string[];
export function alarmScript(options: SiteOptions & { endpointUrl: string }): string;
export function readReport(request: Request, options: SiteOptions & { ignoreHosts?: string[] }): CopyReport | null;
export function alarmMessage(report: CopyReport): AlarmMessage;
export function memoryStore(): Store;
export function shouldNotify(
  store: Store,
  report: Pick<CopyReport, "host" | "site">,
  options?: { dailyLimit?: number; now?: Date }
): Promise<boolean>;
export function createReceiver(
  options: ReceiverOptions
): (request: Request, waitUntil?: (work: Promise<unknown>) => void) => Promise<Response>;
