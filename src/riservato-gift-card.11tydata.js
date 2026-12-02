// the issuing tool is built only where it is protected (Cloudflare Access): RISERVATO=1
export default { permalink: process.env.RISERVATO === "1" ? "/riservato/gift-card/" : false };
