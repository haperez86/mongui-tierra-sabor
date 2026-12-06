package co.mongui.gestion.support;

import org.junit.jupiter.api.extension.ConditionEvaluationResult;
import org.junit.jupiter.api.extension.ExecutionCondition;
import org.junit.jupiter.api.extension.ExtensionContext;

/**
 * Omite (no falla) las pruebas de integración cuando no hay {@code DB_TEST_URL} en el entorno. Se registra con
 * {@code @ExtendWith} en {@link IntegrationTest}; a diferencia de {@code @EnabledIfEnvironmentVariable}, las
 * extensiones sí se heredan en las subclases, así que cubre todas las pruebas de integración concretas.
 */
class RequiresTestDatabase implements ExecutionCondition {

    @Override
    public ConditionEvaluationResult evaluateExecutionCondition(ExtensionContext context) {
        String url = System.getenv(TestDatabaseGuard.ENV);
        if (url == null || url.isBlank()) {
            return ConditionEvaluationResult.disabled(TestDatabaseGuard.ENV + " no está definida en el entorno");
        }
        return ConditionEvaluationResult.enabled(TestDatabaseGuard.ENV + " definida");
    }
}
