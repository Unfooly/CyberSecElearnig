import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { Role } from '@cyberszkolo/shared';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/interfaces/jwt-payload.interface';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { Roles } from '../common/decorators/roles.decorator';
import { RolesGuard } from '../common/guards/roles.guard';
import { SafeIdPipe } from '../common/pipes/safe-id.pipe';
import { CloneTemplateDto, CreateTemplateDto, PreviewTemplateDto, UpdateTemplateDto } from './dto/template.dto';
import { MAX_DRAFT_UPLOAD_BYTES } from './generator/draft-image';
import { PhishingTemplateGeneratorService } from './generator/phishing-template-generator.service';
import { PhishingTemplatesService } from './phishing-templates.service';

// Moduł symulacji phishingowych: wyłącznie ORG_ADMIN (EMPLOYEE i DEPARTMENT_MANAGER dostają 403).
// organizationId zawsze z JWT - nigdy z żądania. Organizacja PENDING dostaje 403 z globalnego guarda (bez wyjątku).
@Controller('phishing/templates')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Role.ORG_ADMIN)
export class PhishingTemplatesController {
  constructor(
    private readonly templates: PhishingTemplatesService,
    private readonly generator: PhishingTemplateGeneratorService,
  ) {}

  @Get()
  list(@CurrentUser() user: AuthenticatedUser) {
    return this.templates.list(user.organizationId);
  }

  // Nowy szablon organizacji (D-284: zapis szkicu z generatora po poprawkach). Ta sama walidacja i sanityzacja co edycja.
  @Post()
  create(@CurrentUser() user: AuthenticatedUser, @Body() dto: CreateTemplateDto) {
    return this.templates.create(user.organizationId, user, dto);
  }

  // Podgląd sanityzacji treści (co zostanie po zapisie); nic nie zapisuje.
  @Post('preview')
  @HttpCode(HttpStatus.OK)
  preview(@Body() dto: PreviewTemplateDto) {
    return this.templates.preview(dto);
  }

  // Generator szkicu ze zrzutu maila (D-284): czy włączony i ile generowań zostało w dziennym limicie organizacji.
  @Get('generate/status')
  generatorStatus(@CurrentUser() user: AuthenticatedUser) {
    return this.generator.status(user.organizationId);
  }

  // Szkic szablonu ze zrzutu maila (D-284); nic nie zapisuje poza wierszem dziennego limitu. Limit rozmiaru egzekwuje
  // Multer PRZED wczytaniem treści; bez pól tekstowych (`fields: 0`), najwyżej 2 części multipart. Throttle, bo każde
  // żądanie to dekodowanie obrazu i płatne wywołanie dostawcy AI (dzienny limit organizacji liczy osobno serwis).
  @Post('generate')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_DRAFT_UPLOAD_BYTES, files: 1, fields: 0, parts: 2 } }))
  generate(@CurrentUser() user: AuthenticatedUser, @UploadedFile() file?: Express.Multer.File) {
    return this.generator.generate(user.organizationId, user, file);
  }

  // Historia zmian szablonów organizacji (kto, kiedy, jakie pola).
  @Get('edits')
  edits(@CurrentUser() user: AuthenticatedUser, @Query('templateId', new SafeIdPipe({ optional: true })) templateId?: string) {
    return this.templates.listEdits(user.organizationId, templateId);
  }

  @Get(':id')
  get(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string) {
    return this.templates.get(user.organizationId, id);
  }

  @Post(':id/clone')
  clone(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string, @Body() dto: CloneTemplateDto) {
    return this.templates.clone(user.organizationId, user, id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string, @Body() dto: UpdateTemplateDto) {
    return this.templates.update(user.organizationId, user, id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@CurrentUser() user: AuthenticatedUser, @Param('id', SafeIdPipe) id: string) {
    await this.templates.remove(user.organizationId, user, id);
  }
}
