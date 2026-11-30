package co.bancoandino.portal.destinos.domain;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.regex.Pattern;

public record DestinationForm(String entidadCodigo, String tipoCuenta, String numeroCuenta,
                              String tipoDocumento, String numeroDocumento, String nombreTitular,
                              String alias, String claveDinamica) {
    private static final Set<String> BANKS = Set.of("0101", "0102", "0103", "0104", "0105", "0106",
            "0107", "0108", "0109", "0110", "0111", "0112");
    private static final Pattern HOLDER = Pattern.compile("[\\p{L}\\p{M}0-9 .,\\x26-]{3,80}");
    private static final int[] NIT_WEIGHTS = {41, 37, 29, 23, 19, 17, 13, 7, 3};

    public record FieldError(String campo, String mensaje) {}

    @Override public String toString() { return "DestinationForm[datos reservados]"; }

    public List<FieldError> validationErrors() {
        var errors = new ArrayList<FieldError>();
        if (entidadCodigo == null || !BANKS.contains(entidadCodigo))
            errors.add(new FieldError("entidadCodigo", "Elige una entidad del catálogo."));
        if (!"AHORROS".equals(tipoCuenta) && !"CORRIENTE".equals(tipoCuenta))
            errors.add(new FieldError("tipoCuenta", "Elige cuenta de ahorros o corriente."));
        if (!matches(numeroCuenta, "[0-9]{6,17}"))
            errors.add(new FieldError("numeroCuenta", "Escribe entre 6 y 17 dígitos."));
        switch (tipoDocumento == null ? "" : tipoDocumento) {
            case "CC" -> {
                if (!matches(numeroDocumento, "[0-9]{6,10}"))
                    errors.add(new FieldError("numeroDocumento", "La cédula debe tener entre 6 y 10 dígitos."));
            }
            case "CE" -> {
                if (!matches(numeroDocumento, "[a-zA-Z0-9]{6,12}"))
                    errors.add(new FieldError("numeroDocumento", "Escribe entre 6 y 12 letras o números."));
            }
            case "PP" -> {
                if (!matches(numeroDocumento, "[a-zA-Z0-9]{5,12}"))
                    errors.add(new FieldError("numeroDocumento", "Escribe entre 5 y 12 letras o números."));
            }
            case "NIT" -> {
                if (!validNit(numeroDocumento))
                    errors.add(new FieldError("numeroDocumento", "Revisa el NIT y su dígito de verificación (123456789-0)."));
            }
            default -> errors.add(new FieldError("tipoDocumento", "Elige un tipo de documento válido."));
        }
        if (nombreTitular == null || !HOLDER.matcher(nombreTitular.strip()).matches()
                || nombreTitular.chars().noneMatch(Character::isLetterOrDigit))
            errors.add(new FieldError("nombreTitular", "Escribe entre 3 y 80 caracteres válidos para el titular."));
        if (!matches(claveDinamica, "[0-9]{6}"))
            errors.add(new FieldError("claveDinamica", "Escribe seis dígitos de la clave vigente."));
        return List.copyOf(errors);
    }

    public static boolean validNit(String nit) {
        if (!matches(nit, "[0-9]{9}-[0-9]")) return false;
        int sum = 0;
        for (int i = 0; i < NIT_WEIGHTS.length; i++) sum += (nit.charAt(i) - '0') * NIT_WEIGHTS[i];
        int remainder = sum % 11;
        int expected = remainder <= 1 ? remainder : 11 - remainder;
        return nit.charAt(10) - '0' == expected;
    }

    private static boolean matches(String input, String regex) {
        return input != null && input.matches(regex);
    }
}
