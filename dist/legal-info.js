/* ==========================================================================
   DADOS DA EMPRESA — EDITE SÓ ESTE ARQUIVO
   Esses dados aparecem nos Termos de Uso, na Política de Privacidade,
   na Política de Cookies e no rodapé de todas as páginas.
   Enquanto um campo estiver vazio, ele aparece destacado em amarelo
   como [PREENCHER] para você não esquecer.
   ========================================================================== */
window.KRAKEN_LEGAL = {
  marca: 'Kraken AI',
  empresa: '',          // Razão social ou nome completo do responsável. Ex.: 'Kraken Tecnologia LTDA'
  documento: '',        // CNPJ ou CPF. Ex.: 'CNPJ 00.000.000/0001-00'
  endereco: '',         // Cidade/UF ou endereço completo. Ex.: 'São Paulo/SP'
  email: '',            // E-mail de atendimento. Ex.: 'contato@seudominio.com.br'
  emailPrivacidade: '', // E-mail do encarregado (LGPD). Pode ser o mesmo do atendimento.
  encarregado: '',      // Nome do encarregado de dados (DPO). Ex.: 'Fulano de Tal'
  foro: '',             // Cidade do foro. Ex.: 'São Paulo/SP'
  atualizado: '30 de outubro de 2026'
};

(() => {
  const info = window.KRAKEN_LEGAL;
  const fallback = { emailPrivacidade: info.email, foro: info.endereco };
  function fill() {
    document.querySelectorAll('[data-legal]').forEach(node => {
      const key = node.getAttribute('data-legal');
      const value = (info[key] || fallback[key] || '').trim();
      if (value) {
        node.textContent = value;
        node.classList.remove('fill-missing');
        if (node.tagName === 'A' && /email/i.test(key)) node.href = 'mailto:' + value;
      } else {
        node.textContent = '';
        node.classList.remove('fill-missing');
      }
    });
    // Rodapé: esconde separadores de campos vazios para não ficar "·  ·"
    document.querySelectorAll('[data-legal-optional]').forEach(node => {
      const key = node.getAttribute('data-legal-optional');
      node.hidden = !(info[key] || '').trim();
      const target = node.querySelector('[data-legal-value]');
      if (target) target.textContent = (info[key] || '').trim();
    });
  }
  document.readyState === 'loading' ? document.addEventListener('DOMContentLoaded', fill) : fill();
})();
