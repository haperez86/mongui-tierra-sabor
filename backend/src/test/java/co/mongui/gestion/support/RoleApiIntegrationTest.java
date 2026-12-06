package co.mongui.gestion.support;

import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.post;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.status;

import java.util.Map;

import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.MediaType;
import org.springframework.test.web.servlet.ResultActions;
import org.springframework.test.web.servlet.request.MockHttpServletRequestBuilder;

import co.mongui.gestion.users.application.UserService;
import co.mongui.gestion.users.domain.Role;
import tools.jackson.databind.ObjectMapper;

/**
 * Base para pruebas de API por rol: siembra un usuario de cada perfil (admin, camila=CASHIER, laura=WAITER,
 * jorge=KITCHEN; la contraseña es el usuario + "123") y ofrece {@link #as} para llamar con su sesión real.
 */
public abstract class RoleApiIntegrationTest extends IntegrationTest {

    protected final ObjectMapper json = new ObjectMapper();

    @Autowired
    protected UserService users;

    @BeforeEach
    void seedRoleUsers() {
        users.create("admin", "Administrador", "admin123", Role.ADMIN);
        users.create("camila", "Camila Caja", "camila123", Role.CASHIER);
        users.create("laura", "Laura Gómez", "laura123", Role.WAITER);
        users.create("jorge", "Jorge Cocina", "jorge123", Role.KITCHEN);
    }

    protected String login(String username) throws Exception {
        String body = mockMvc.perform(post("/api/v1/auth/login").contentType(MediaType.APPLICATION_JSON)
                .content(json.writeValueAsString(Map.of("username", username, "password", username + "123"))))
                .andExpect(status().isOk()).andReturn().getResponse().getContentAsString();
        return json.readTree(body).get("token").asString();
    }

    protected ResultActions as(String username, MockHttpServletRequestBuilder request, Object body)
            throws Exception {
        request.header("Authorization", "Bearer " + login(username));
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mockMvc.perform(request);
    }

    /** Llamada con un token ya obtenido (útil cuando la prueba fija el reloj después de iniciar sesión). */
    protected ResultActions withToken(String token, MockHttpServletRequestBuilder request, Object body)
            throws Exception {
        request.header("Authorization", "Bearer " + token);
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mockMvc.perform(request);
    }

    /** Llamada sin sesión. */
    protected ResultActions anonymous(MockHttpServletRequestBuilder request, Object body) throws Exception {
        if (body != null) {
            request.contentType(MediaType.APPLICATION_JSON).content(json.writeValueAsString(body));
        }
        return mockMvc.perform(request);
    }
}
