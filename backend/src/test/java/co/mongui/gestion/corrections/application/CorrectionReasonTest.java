package co.mongui.gestion.corrections.application;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;

import co.mongui.gestion.shared.error.BusinessException;

class CorrectionReasonTest {

    @Test
    @DisplayName("un motivo de 10 a 200 caracteres (después de recortar) es válido y se devuelve recortado")
    void acceptsTrimmedReasonInRange() {
        assertThat(CorrectionService.reason("  Error de carga  ")).isEqualTo("Error de carga");
        assertThat(CorrectionService.reason("a".repeat(10))).hasSize(10);
        assertThat(CorrectionService.reason("a".repeat(200))).hasSize(200);
    }

    @Test
    @DisplayName("menos de 10 caracteres después de recortar: 400 con mensaje que dice el mínimo y cuántos tiene")
    void rejectsShortReason() {
        assertThatThrownBy(() -> CorrectionService.reason("  corto    ")).isInstanceOfSatisfying(BusinessException.class, e -> {
            assertThat(e.getStatus()).isEqualTo(HttpStatus.BAD_REQUEST);
            assertThat(e.getProperties()).containsEntry("code", "REASON_REQUIRED");
            assertThat(e.getMessage()).isEqualTo("El motivo debe tener al menos 10 caracteres (tiene 5).");
        });
        assertThatThrownBy(() -> CorrectionService.reason("a".repeat(9))).isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("el relleno de espacios no cuenta: 9 letras con espacios alrededor siguen siendo cortas")
    void paddingDoesNotCount() {
        assertThatThrownBy(() -> CorrectionService.reason("     " + "a".repeat(9) + "     ")).isInstanceOf(BusinessException.class);
    }

    @Test
    @DisplayName("vacío, en blanco o nulo: 400 REASON_REQUIRED con el mensaje general")
    void rejectsBlankReason() {
        for (String raw : new String[] { null, "", "   " }) {
            assertThatThrownBy(() -> CorrectionService.reason(raw)).isInstanceOfSatisfying(BusinessException.class, e -> {
                assertThat(e.getProperties()).containsEntry("code", "REASON_REQUIRED");
                assertThat(e.getMessage()).isEqualTo(CorrectionService.REASON_REQUIRED);
            });
        }
    }

    @Test
    @DisplayName("más de 200 caracteres: 400 con el máximo")
    void rejectsLongReason() {
        assertThatThrownBy(() -> CorrectionService.reason("a".repeat(201))).isInstanceOfSatisfying(BusinessException.class,
                e -> assertThat(e.getMessage()).isEqualTo("El motivo admite hasta 200 caracteres (tiene 201)."));
    }
}
