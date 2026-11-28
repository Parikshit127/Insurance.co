import { Global, Module } from '@nestjs/common';
import { ObjectStorageService } from './storage.service';
import { DOCUMENT_SCANNER, documentScannerProvider } from './scanner';

@Global()
@Module({
  providers: [ObjectStorageService, documentScannerProvider],
  exports: [ObjectStorageService, DOCUMENT_SCANNER],
})
export class StorageModule {}
