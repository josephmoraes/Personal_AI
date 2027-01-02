const retired = () => Response.json({error:"Integração descontinuada."},{status:410});
export const GET = retired;
export const POST = retired;
