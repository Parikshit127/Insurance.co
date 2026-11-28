import { Logger, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Config } from '../../config/configuration';

export interface ScanResult {
  clean: boolean;
  detail?: string;
}

/** Malware scan of an object still in quarantine. Nothing is promoted without a clean result. */
export interface DocumentScanner {
  readonly name: string;
  scan(key: string): Promise<ScanResult>;
}

export const DOCUMENT_SCANNER = Symbol('DOCUMENT_SCANNER');

/**
 * Accepts everything. Exists because ClamAV publishes no arm64 image, so the
 * scan container cannot run on the development machines. It is not a scanner.
 */
export class DevNoopScanner implements DocumentScanner {
  readonly name = 'noop';
  async scan(): Promise<ScanResult> {
    return { clean: true, detail: 'NOT SCANNED — development no-op scanner' };
  }
}

export const documentScannerProvider: Provider = {
  provide: DOCUMENT_SCANNER,
  inject: [ConfigService],
  useFactory: (config: ConfigService<Config, true>): DocumentScanner => {
    if (config.get('NODE_ENV') === 'production') {
      // Fail the boot rather than accept real uploads unscanned. Remove once a
      // ClamAV-backed scanner exists and DOCUMENT_SCANNER can select it.
      throw new Error('No malware scanner is available: the only implementation is the development no-op.');
    }
    new Logger('DocumentScanner').warn('Using the no-op document scanner — uploads are NOT virus-scanned.');
    return new DevNoopScanner();
  },
};
