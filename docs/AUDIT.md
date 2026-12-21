# Controle van Unavailable Times in de Audit API

## Uitkomst

Er was geen aangemelde tenant, live servicemapping of geanonimiseerd voorbeeld beschikbaar. Registratie van Unavailable Times blijft onbevestigd. Geen van de drie velden (aanmaak, laatste wijziging, actor) kan daarom worden ingevuld. Ook een laatst teruggevonden wijziging vereist bewijs per blok.

De officiële [Swagger-specificatie](https://github.com/MyPureCloud/platform-client-sdk-javascript/blob/753e358798f13f985bfa948d04c98c78c9cf3b06/swagger.json), [AuditApi](https://github.com/MyPureCloud/platform-client-sdk-javascript/blob/753e358798f13f985bfa948d04c98c78c9cf3b06/build/docs/AuditApi.md) en [JavaScript SDK 268.1.0](https://www.npmjs.com/package/purecloud-platform-client-v2/v/268.1.0) beschrijven de volgende contracten. De Help-site was vanuit deze omgeving ontoegankelijk (403).

- Latest Saved levert via UnavailableTime een optionele unieke id, timeSpan en optionele notes. Original gebruikt AgentScheduleUnavailableTime met timeSpan en optionele notes. Deze perioden, de ophaaltijd en de rooster- en agentmetadata leveren geen mutatietijd van het blok.
- Alle zeven onderstaande auditroutes vereisen audits:audit:view. De app wijzigt geen rechten of OAuth-instellingen. Het bestaande wfm:unavailableTimes:view bewijst geen audittoegang.

## Diagnose in de editor

Open een bestaand blok, vouw **Geavanceerde diagnose** uit en kies **Historie onderzoeken**. Alleen GET /api/v2/audits/query/servicemapping wordt aangeroepen. Klap een dienst open om de exacte entiteiten en acties te zien. De catalogus is tenantbreed, zonder filter op medewerker, blok of periode. Het schema is services[] met name en entities[], elk met name en actions[] van strings. Er is geen paginering voor de mapping. Een ontbrekend veld maakt de diagnose onvolledig. Een vermelding bewijst alleen welke namen beschikbaar zijn.

De gegevens blijven in het geheugen van de geopende editor. De API-diagnose ontvangt geen auditpayload. Eén aanvraag tegelijk, afbreken na 15 seconden of bij selectiewissel, geen automatische herhaling. Bij 403 laat een bevoegde beheerder de controle uitvoeren. Bij 429 wacht de app bij een nieuwe poging op Retry-After. Een verlopen sessie valt onder de bestaande centrale 401-afhandeling.

## Querycontract voor de tenantcontrole

Alle volgende paden zijn relatief aan /api/v2/audits/query. GET heeft geen body. De app voert deze stappen niet uit. Gebruik in een geautoriseerde testtenant de API Explorer en beperk de periode tot een bekende testhandeling.

1. POST op het basispad. Alleen interval is verplicht in het schema. Een minimale synthetische body is `{"interval":"2026-03-29T00:00:00Z/2026-03-29T00:10:00Z"}`. Vul voor een gerichte zoekopdracht serviceName met de exacte mappingnaam. Optioneel zijn filters (array van objecten met verplichte strings property en value) en sort (bijvoorbeeld `[{"name":"Timestamp","sortOrder":"ascending"}]`, ook descending). Geldige property-namen zijn UserId, TrusteeOrganizationId, ClientId, Action, EntityType en EntityId. Neem acties en typen letterlijk uit de betreffende mapping. Veronderstel geen betekenis van UserId als doelmedewerker of EntityId als blok-ID.
2. POST en GET /{transactionId} leveren AuditQueryExecutionStatusResponse (200 of 202) met onder meer id, state, startDate, interval, serviceName, filters en sort. Gebruik id als transactionId. Begrens het wachten bij Queued/Running, stop bij Failed/Cancelled of onbekende status en lees alleen resultaten bij Succeeded. De querytijd is geen gebeurtenistijd.
3. GET /{transactionId}/results met optioneel pageSize (standaard 25, maximaal 500), cursor, expand en allowRedirect. Begin zonder cursor. Verwerk id, pageSize, entities[] en vervolg met de ontvangen cursor totdat deze ontbreekt. Een herhaalde cursor, ontbrekende pagina of fout maakt de reeks onvolledig. Bij 302 met downloadUrl verklein de pagina en probeer dezelfde positie opnieuw. Stuur geen bearer-token door naar een downloadhost.
4. GET /realtime/servicemapping geeft de afzonderlijke realtimecatalogus. POST /realtime heeft dezelfde bodyvelden als de gewone query plus optionele gehele pageNumber en pageSize. Verwerk entities[], pageNumber, pageSize, total en pageCount over alle pagina’s. POST /realtime/related vereist `{"auditId":"<audit-ID>"}` met optionele trustorOrgId en sort en levert entities[]. Beide POST-routes ondersteunen expand als queryparameter.
5. Realtime bestrijkt volgens de SDK slechts 14 dagen voor bepaalde diensten. De gewone query is bedoeld voor oudere gegevens. In de gecontroleerde contracten is geen algemene garantie gevonden voor retentie, maximale gewone zoekperiode, indexeringsvertraging of volledigheid per WFM-actie. Controleer die grenzen afzonderlijk bij Genesys en in de tenant. Een lege periode sluit eerdere of vertraagde wijzigingen niet uit.

## Bewijs per blok

Gebruik bestaande gecontroleerde testhandelingen of laat een bevoegde tester deze apart uitvoeren. Bewaar geen ruwe gebeurtenissen in de repository. Leg alleen veldpaden, betekenis en geanonimiseerde uitkomsten vast.

1. Vergelijk een bekende aanmaak, twee wijzigingen aan hetzelfde blok, een ander blok bij dezelfde medewerker en een tweede medewerker. Controleer serviceName, entityType, action, entity.id, context en entityChanges[].entityId tegen de unieke blok-ID, doelmedewerker en eventuele BU/MU. Er is geen bevestigde sleutel voor die context. Een tekstmatch, alleen een medewerker of aanwezigheid in een lijst is onvoldoende.
2. Controleer bij bulk per object de volledige oude en nieuwe toestand. PropertyChange bevat property, oldValues en newValues. EntityChange bevat onder meer entityId, entityType, oldValues en newValues. De waarden zijn stringarrays zonder bewezen WFM-structuur. Eis een aantoonbare toevoeging of inhoudelijke wijziging. Sluit ongewijzigde buren uit. Alleen status SUCCESS komt in aanmerking, nooit FAILURE of WARNING.
3. eventDate is het logtijdstip. Verifieer de relatie met het moment van de geslaagde mutatie. Controleer user, client, level en initiator afzonderlijk tegen de bekende uitvoerder, inclusief systeem- en clientacties. De eigenaar is geen fallback. Zonder bewijs geen naamlookup.
4. Een reeks wijzigingen bewijst geen aanmaak. Vergelijk absolute tijden onafhankelijk van de paginavolgorde. Alleen bij volledige dekking tot het relevante peilmoment is een definitieve laatste wijziging verdedigbaar. Anders hoogstens ‘Laatst teruggevonden wijziging’ met periode en beperking. Gebruik dd-MM-yyyy HH:mm in Europe/Amsterdam.
5. De synthetische tests controleren de grens tussen mapping en gebeurtenisresultaten, annulering en foutafhandeling. Positieve bloktoewijzing, paginaverwerking, actorresolutie en volledigheid vereisen eerst bovenstaande tenantvalidatie.

## Afzonderlijk toekomstvoorstel

Een eigen beveiligd register kan na bevestigde mutaties via deze app de blok-ID, uitvoerder en het bevestigingstijdstip vastleggen onder een expliciet toegangs- en bewaarbeleid. Dat reconstrueert geen oudere of externe wijzigingen en bewijst geen Genesys-mutatieklok.
