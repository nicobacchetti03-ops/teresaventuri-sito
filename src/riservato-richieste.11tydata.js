// built only where /riservato is protected (Cloudflare Access): RISERVATO=1
export default { permalink: process.env.RISERVATO === "1" ? "/riservato/richieste/" : false };
