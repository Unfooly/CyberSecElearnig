import { createHash } from 'node:crypto';

// Manifest dodatku „Zgłoś phishing” w Outlooku (D-285, format XML „add-in only”). Admin organizacji pobiera go z „Ustawień
// organizacji” i wgrywa w centrum administracyjnym Microsoft 365 (Zintegrowane aplikacje). Adresy w manifeście to adres TEJ
// instalacji (FRONTEND_URL, inaczej SITE_URL) - nigdy z nagłówków żądania (Host da się podrobić).

/** Origin aplikacji dla manifestu albo null. Wyłącznie https (Outlook wymaga SSL); http tylko localhost poza produkcją. */
export function resolveAddinOrigin(raw: string | undefined, production: boolean): string | null {
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && local && !production)) return null;
  if (url.username || url.password || !/^[a-z0-9.-]+$/i.test(url.hostname)) return null;
  return url.origin;
}

/** Stały identyfikator dodatku dla danej instalacji (GUID z SHA-256 originu): ten sam przy każdym pobraniu, inny w teście i produkcji. */
export function addinId(origin: string): string {
  const hex = createHash('sha256').update(`unfooly-outlook-report:${origin}`).digest('hex');
  const variant = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-5${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

const escapeXml = (value: string) =>
  value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');

/** Wersja manifestu - podbij przy zmianie przycisku, uprawnień albo adresów (Microsoft 365 aktualizuje dodatek po wersji). */
export const ADDIN_VERSION = '1.1.0.0'; // 1.1: przycisk „Sprawdź maila” (D-288)

export function buildOutlookManifest(origin: string): string {
  const o = escapeXml(origin);
  const icon = (size: number) => `${o}/outlook/icon-${size}.png`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<OfficeApp xmlns="http://schemas.microsoft.com/office/appforoffice/1.1" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" xmlns:bt="http://schemas.microsoft.com/office/officeappbasictypes/1.0" xsi:type="MailApp">
  <Id>${addinId(origin)}</Id>
  <Version>${ADDIN_VERSION}</Version>
  <ProviderName>Unfooly</ProviderName>
  <DefaultLocale>pl-PL</DefaultLocale>
  <DisplayName DefaultValue="Unfooly - Sprawdź i zgłoś phishing"/>
  <Description DefaultValue="Sprawdź, czy wiadomość ma cechy phishingu, i zgłoś podejrzaną do osób odpowiedzialnych za bezpieczeństwo w Twojej firmie."/>
  <IconUrl DefaultValue="${icon(64)}"/>
  <HighResolutionIconUrl DefaultValue="${icon(128)}"/>
  <SupportUrl DefaultValue="${o}/"/>
  <AppDomains>
    <AppDomain>${o}</AppDomain>
  </AppDomains>
  <Hosts>
    <Host Name="Mailbox"/>
  </Hosts>
  <Requirements>
    <Sets>
      <Set Name="Mailbox" MinVersion="1.5"/>
    </Sets>
  </Requirements>
  <FormSettings>
    <Form xsi:type="ItemRead">
      <DesktopSettings>
        <SourceLocation DefaultValue="${o}/outlook/taskpane.html"/>
        <RequestedHeight>300</RequestedHeight>
      </DesktopSettings>
    </Form>
  </FormSettings>
  <Permissions>ReadItem</Permissions>
  <Rule xsi:type="RuleCollection" Mode="Or">
    <Rule xsi:type="ItemIs" ItemType="Message" FormType="Read"/>
  </Rule>
  <DisableEntityHighlighting>false</DisableEntityHighlighting>
  <VersionOverrides xmlns="http://schemas.microsoft.com/office/mailappversionoverrides" xsi:type="VersionOverridesV1_0">
    <Requirements>
      <bt:Sets DefaultMinVersion="1.5">
        <bt:Set Name="Mailbox"/>
      </bt:Sets>
    </Requirements>
    <Hosts>
      <Host xsi:type="MailHost">
        <DesktopFormFactor>
          <ExtensionPoint xsi:type="MessageReadCommandSurface">
            <OfficeTab id="TabDefault">
              <Group id="unfoolyReportGroup">
                <Label resid="Group.Label"/>
                <Control xsi:type="Button" id="unfoolyCheckButton">
                  <Label resid="CheckButton.Label"/>
                  <Supertip>
                    <Title resid="CheckButton.Label"/>
                    <Description resid="CheckButton.Tooltip"/>
                  </Supertip>
                  <Icon>
                    <bt:Image size="16" resid="Icon.16"/>
                    <bt:Image size="32" resid="Icon.32"/>
                    <bt:Image size="80" resid="Icon.80"/>
                  </Icon>
                  <Action xsi:type="ShowTaskpane">
                    <SourceLocation resid="Check.Url"/>
                  </Action>
                </Control>
                <Control xsi:type="Button" id="unfoolyReportButton">
                  <Label resid="Button.Label"/>
                  <Supertip>
                    <Title resid="Button.Label"/>
                    <Description resid="Button.Tooltip"/>
                  </Supertip>
                  <Icon>
                    <bt:Image size="16" resid="Icon.16"/>
                    <bt:Image size="32" resid="Icon.32"/>
                    <bt:Image size="80" resid="Icon.80"/>
                  </Icon>
                  <Action xsi:type="ShowTaskpane">
                    <SourceLocation resid="Taskpane.Url"/>
                  </Action>
                </Control>
              </Group>
            </OfficeTab>
          </ExtensionPoint>
        </DesktopFormFactor>
      </Host>
    </Hosts>
    <Resources>
      <bt:Images>
        <bt:Image id="Icon.16" DefaultValue="${icon(16)}"/>
        <bt:Image id="Icon.32" DefaultValue="${icon(32)}"/>
        <bt:Image id="Icon.80" DefaultValue="${icon(80)}"/>
      </bt:Images>
      <bt:Urls>
        <bt:Url id="Taskpane.Url" DefaultValue="${o}/outlook/taskpane.html"/>
        <bt:Url id="Check.Url" DefaultValue="${o}/outlook/check.html"/>
      </bt:Urls>
      <bt:ShortStrings>
        <bt:String id="Group.Label" DefaultValue="Unfooly"/>
        <bt:String id="CheckButton.Label" DefaultValue="Sprawdź maila"/>
        <bt:String id="Button.Label" DefaultValue="Zgłoś phishing"/>
      </bt:ShortStrings>
      <bt:LongStrings>
        <bt:String id="CheckButton.Tooltip" DefaultValue="Sprawdź, czy ta wiadomość ma typowe cechy phishingu. Sprawdzenie odbywa się w Outlooku."/>
        <bt:String id="Button.Tooltip" DefaultValue="Zgłoś tę wiadomość jako podejrzaną do osób odpowiedzialnych za bezpieczeństwo w Twojej firmie."/>
      </bt:LongStrings>
    </Resources>
  </VersionOverrides>
</OfficeApp>
`;
}
