# Notas para o revisor da Apple (campo "Notes" em App Review Information)

Colar o texto abaixo (em inglês, que é o idioma do revisor) e preencher os campos marcados.

---
Reservajato is a booking app for car washes in Brazil (Portuguese-language). Drivers find a car wash,
book a free time slot and get notified; car wash owners manage the day's schedule.

NO LOGIN IS REQUIRED to use the driver side. The app opens directly on "Buscar" (Search).

NATIVE FEATURES (beyond the website):
1. Native tab bar with 3 tabs: Buscar, Minhas reservas, Painel.
2. "Minhas reservas" is a fully native screen. Bookings are stored on the device (AsyncStorage) and the
   list opens offline. Empty state is native too.
3. Push notifications via APNs (booking confirmed, reminder, car ready, cancelled; owners get new
   booking/cancellation alerts). Permission is requested only after the first booking or when the owner
   opens the dashboard, with an in-app explanation first.
4. Native "Sem conexão" (offline) screen with retry; links to WhatsApp, maps, phone and email open the
   corresponding system apps.
5. Location ("Perto de mim") uses the iOS permission prompt, "when in use" only.

HOW TO TEST (driver, no account):
1. Open the app > tab "Buscar" > pick any car wash (e.g. "[SLUG DE TESTE]") > choose a service, day, time slot
   and enter any name and phone > confirm. The booking appears in "Minhas reservas".
2. Allow notifications when asked.

HOW TO TEST (owner / dashboard) - DEMO ACCOUNT:
- Tab "Painel" > log in with:
  E-mail: [PREENCHER: conta demo]
  Password: [PREENCHER: senha da conta demo]
- This account owns a demo car wash with sample services and bays. No real customer data.

HOW TO TRIGGER A TEST PUSH:
1. On the device A, make a booking at the demo car wash (steps above) and allow notifications.
2. On the device B (or a browser), log in to the owner dashboard with the demo account at
   https://www.reservajato.com.br/dashboard and click "Confirm" on that booking: device A receives
   "Booking confirmed". Marking it "Carro pronto" sends "Car ready".
3. Alternatively, with device A logged in to "Painel" using the demo account, make a new booking from a
   browser: device A receives the owner's "new booking" alert.

No in-app purchases, no ads, no tracking, no third-party analytics. Payment is made at the car wash.
Contact: [PREENCHER: telefone e e-mail do responsável]
---

## Campos de App Review Information
- Sign-in required: marcar "Sign-in required" só para a parte do dono e informar a conta demo acima
  (a parte do motorista não exige login).
- Contato: nome, telefone (com +55) e e-mail do responsável (preencher pelo usuário).

## Pendências do usuário
- Criar a conta demo do dono (cadastro normal em /para-lava-jatos) com um lava-jato de teste, serviços,
  box e horários abertos nos próximos 14 dias, e informar e-mail e senha aqui. Não usar conta real.
- Manter esse lava-jato com horários livres durante toda a revisão.
- Estar de plantão: o revisor pode testar a qualquer hora, inclusive de madrugada.
