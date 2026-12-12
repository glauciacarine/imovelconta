# Registro de mudanças

Tudo o que mudou no ImovelConta, das mudanças mais novas para as mais antigas.

## Dezembro de 2026

### Adicionado
- **Cobrança única do mês**: aluguel + água + condomínio + IPTU numa cobrança só, paga de uma vez, sem os centavos (arredondada para baixo). A internet é cobrada separada.
- **Vencimento padrão no dia 5** do mês seguinte ao mês de consumo (novembro vence em 05/12).
- **Conta de água pelo PDF da Corsan**: o sistema lê água, esgoto, serviço básico, total e vencimento, e mostra o rateio antes de lançar.
- **Contas de luz em lote**: vários PDFs da RGE de uma vez, com o apartamento reconhecido pelo número da instalação (inclusive apartamentos inativos).
- **Histórico** por apartamento ou por mês, com planilha para o Excel e opção de imprimir ou salvar em PDF. A internet tem total separado.
- **Pendências** no painel do administrador: cobranças e internet em aberto, contas do mês que faltam lançar e pedidos de nova senha.
- **Aba "Itens emprestados"** para as moradoras, só para leitura.
- **Botão "Baixar PDF"** na conta de luz da moradora.
- Página de **Privacidade** (LGPD).
- **Testes automáticos** das regras de dinheiro e da leitura dos PDFs, rodando no GitHub a cada envio.
- Importador de histórico de planilhas antigas (`python -m app.importar_historico`).

### Mudado
- Menu do administrador agrupado: **Painel · Cobranças · Cadastros · Avisos**.
- Confirmações e avisos de sucesso no estilo do site, no lugar das caixas do navegador.
- Tabelas viram cartões no celular.
- A moradora vê a água como **CORSAN**, num valor só, sem o PDF da conta do prédio (bloqueado também no servidor).
- O rateio da taxa de serviço da água inclui todos os apartamentos marcados para dividir a taxa, ativos ou não.

### Antes disso
- Cadastro de apartamentos, moradores(as), avisos, prédio e redes Wi-Fi.
- Administradores com os mesmos acessos e botão "Ver painel" para ver como a moradora vê.
- Publicação na internet com Cloudflare Tunnel, HTTPS, limite de tentativas de login e backups diários.
