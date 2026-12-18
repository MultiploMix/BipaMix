import java.nio.file.*;
import java.security.*;
import java.util.Base64;
public class SignChannel {
 public static void main(String[] args)throws Exception{
  KeyStore ks=KeyStore.getInstance(new java.io.File(args[0]),"android".toCharArray());
  PrivateKey key=(PrivateKey)ks.getKey("androiddebugkey","android".toCharArray());
  byte[] payload=Files.readAllBytes(Path.of(args[1]));
  Signature signer=Signature.getInstance("SHA256withRSA");
  signer.initSign(key);
  signer.update(payload);
  byte[] signature=signer.sign();
  String envelope="{\"payload\":\""+Base64.getEncoder().encodeToString(payload)+"\",\"signature\":\""+Base64.getEncoder().encodeToString(signature)+"\"}";
  Files.writeString(Path.of(args[2]),envelope);
  Signature verifier=Signature.getInstance("SHA256withRSA");
  verifier.initVerify(ks.getCertificate("androiddebugkey"));
  verifier.update(payload);
  if(!verifier.verify(signature))throw new IllegalStateException("Assinatura inválida");
  System.out.println("Manifesto assinado e verificado");
 }
}
