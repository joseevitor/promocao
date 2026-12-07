// ============================================================
// Gera QR Codes de teste (imagens SVG) pra eu usar na demonstração,
// já que eu não tenho as embalagens dos biscoitos :)
// Baseado no exemplo da aula (biblioteca qrcode-svg).
//
// Uso:  node gerar_qr.js              -> gera 1001 até 1005
//       node gerar_qr.js 123 456 abc  -> gera os códigos que eu escolher
// Os arquivos vão pra pasta "qrs".
// ============================================================
const QRCode = require('qrcode-svg');
const fs = require('fs');
const path = require('path');

const pasta = path.join(__dirname, 'qrs');
if (!fs.existsSync(pasta)) fs.mkdirSync(pasta);

let codigos = process.argv.slice(2);
if (codigos.length === 0) {
  codigos = ['1001', '1002', '1003', '1004', '1005'];
}

codigos.forEach(codigo => {
  const qrcode = new QRCode({
    content: codigo,
    padding: 4,
    width: 512,
    height: 512,
    color: '#000000',
    background: '#ffffff',
    ecl: 'L'
  });

  const arquivo = path.join(pasta, 'qr_' + codigo + '.svg');
  qrcode.save(arquivo, function (erro) {
    if (erro) console.log('deu erro no código ' + codigo);
    else console.log('Pronto: ' + arquivo);
  });
});
