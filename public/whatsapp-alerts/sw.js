self.addEventListener("push", (event) => {
  const unassigned = event.data?.json()?.unassigned === true;
  event.waitUntil(
    self.registration.showNotification("Gandharva · WhatsApp", {
      body: unassigned
        ? "An unassigned chat needs attention."
        : "New message in the shared inbox.",
      tag: unassigned ? "wa-unassigned" : "wa-message",
      icon: "/icon.png",
      data: { unassigned },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.openWindow(
      "/dashboard/whatsapp?view=" +
        (event.notification.data?.unassigned ? "queries" : "inbox"),
    ),
  );
});
