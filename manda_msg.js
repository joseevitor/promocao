// ============================================================
// Ferramenta de linha de comando da empresa.
// Uso:  node manda_msg.js 123 "Parabéns, você foi sorteado!"
//
// 1) acha no banco o QR Code informado
// 2) descobre qual cliente cadastrou ele
// 3) manda a notificação push pro aparelho desse cliente
// ============================================================
const { webpush, cliente, conectar } = require('./config');

async function main() {
  const codigo = process.argv[2];
  const mensagem = process.argv[3];

  if (!codigo || !mensagem) {
    console.log('Uso: node manda_msg.js <codigo_do_qrcode> "<mensagem>"');
    process.exitCode = 1;
    return;
  }

  const db = await conectar();

  // passo 1: procura o QR Code
  const qr = await db.collection('qrcodes').findOne({ codigo: codigo });
  if (!qr) {
    console.log('Nenhum cliente cadastrou o QR Code "' + codigo + '".');
    process.exitCode = 1;
    return;
  }

  // passo 2: procura o dono dele
  const dono = await db.collection('usuarios').findOne({ _id: qr.usuarioId });
  console.log('QR Code "' + codigo + '" cadastrado pelo cliente: ' + dono.usuario);

  if (!dono.subscription) {
    console.log('Esse cliente não ativou as notificações no aplicativo, não dá pra avisar.');
    process.exitCode = 1;
    return;
  }

  // passo 3: manda o push
  const conteudo = JSON.stringify({
    titulo: 'Promoção Biscoitos X',
    mensagem: mensagem
  });

  try {
    await webpush.sendNotification(dono.subscription, conteudo);
    console.log('Notificação enviada com sucesso!');
  } catch (erro) {
    console.log('Erro ao enviar a notificação:', erro.statusCode || '', erro.body || erro.message);
    // 404 ou 410 = o aparelho cancelou a inscrição, então apago do banco
    if (erro.statusCode === 404 || erro.statusCode === 410) {
      await db.collection('usuarios').updateOne(
        { _id: dono._id },
        { $set: { subscription: null } }
      );
      console.log('A inscrição estava vencida e foi removida da conta do cliente.');
    }
    process.exitCode = 1;
  }
}

main()
  .catch(erro => {
    console.error('Erro:', erro.message);
    process.exitCode = 1;
  })
  .finally(() => cliente.close());
