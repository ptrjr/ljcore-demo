(() => {
  fetch('/api/ambiente').then(r => r.ok ? r.json() : null).then(ambiente => {
    if (!ambiente?.demo) return;
    const aviso = document.createElement('aside');
    aviso.setAttribute('role', 'status');
    aviso.dataset.ambienteDemo = 'true';
    aviso.textContent = `DEMONSTRAÇÃO — dados fictícios; integrações desativadas. Cenários: ${ambiente.periodo || 'consulte o terminal'}.`;
    aviso.style.cssText = 'padding:12px;margin:12px;background:#fff3cd;color:#573b00;border:1px solid #dfb653;border-radius:8px;line-height:1.5;';
    (document.querySelector('main') || document.body).prepend(aviso);
  }).catch(() => {});
  const botao = document.querySelector(
    "[data-abrir-menu]"
  );

  const overlay = document.querySelector(
    "[data-fechar-menu]"
  );

  const menu = document.querySelector(
    ".lj-sidebar"
  );

  function fecharMenu() {
    document.body.classList.remove(
      "menu-aberto"
    );

    botao?.setAttribute(
      "aria-expanded",
      "false"
    );
  }

  botao?.addEventListener(
    "click",
    () => {
      const aberto =
        document.body.classList.toggle(
          "menu-aberto"
        );

      botao.setAttribute(
        "aria-expanded",
        String(aberto)
      );
    }
  );

  overlay?.addEventListener(
    "click",
    fecharMenu
  );

  menu
    ?.querySelectorAll("a")
    .forEach((link) =>
      link.addEventListener(
        "click",
        fecharMenu
      )
    );

  window.addEventListener(
    "keydown",
    (evento) => {
      if (evento.key === "Escape") {
        fecharMenu();
      }
    }
  );
})();
