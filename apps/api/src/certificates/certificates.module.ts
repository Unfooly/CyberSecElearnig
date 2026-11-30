import { Module } from '@nestjs/common';
import { CertificatesController, CertificateVerificationController } from './certificates.controller';
import { CertificatesService } from './certificates.service';

@Module({
  controllers: [CertificateVerificationController, CertificatesController],
  providers: [CertificatesService],
})
export class CertificatesModule {}
