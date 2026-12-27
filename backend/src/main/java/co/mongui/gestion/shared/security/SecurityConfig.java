package co.mongui.gestion.shared.security;

import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.http.HttpMethod;
import org.springframework.security.config.annotation.method.configuration.EnableMethodSecurity;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.crypto.bcrypt.BCryptPasswordEncoder;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.core.convert.converter.Converter;
import org.springframework.security.authentication.AbstractAuthenticationToken;
import org.springframework.security.oauth2.jwt.Jwt;

/**
 * Seguridad: sin sesión, login y health públicos; el resto exige JWT (HS256) válido de un usuario activo.
 */
@Configuration
@EnableMethodSecurity
class SecurityConfig {

    @Bean
    SecurityFilterChain apiSecurity(HttpSecurity http, ProblemSecurityHandlers problemHandlers,
            Converter<Jwt, AbstractAuthenticationToken> jwtAuthenticationConverter) throws Exception {
        http
                .csrf(AbstractHttpConfigurer::disable)
                .httpBasic(AbstractHttpConfigurer::disable)
                .formLogin(AbstractHttpConfigurer::disable)
                .logout(AbstractHttpConfigurer::disable)
                .sessionManagement(s -> s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
                .authorizeHttpRequests(auth -> auth
                        .requestMatchers(HttpMethod.GET, "/api/v1/health").permitAll()
                        .requestMatchers(HttpMethod.POST, "/api/v1/auth/login").permitAll()
                        .requestMatchers("/error").permitAll()
                        // Autorización por ruta: se decide en la cadena de filtros, ANTES de enlazar y validar el
                        // cuerpo (con solo @PreAuthorize, un 400 de validación le ganaba al 403). Las reglas más
                        // específicas van primero. @PreAuthorize en cada método queda como segunda capa; al agregar
                        // un controlador, su regla por ruta va aquí.
                        .requestMatchers(HttpMethod.GET, "/api/v1/users/waiters").hasAnyRole("ADMIN", "CASHIER")
                        .requestMatchers("/api/v1/users", "/api/v1/users/**").hasRole("ADMIN")
                        // Menú: lectura para los cuatro perfiles (el controlador filtra por rol); el resto, ADMIN.
                        .requestMatchers(HttpMethod.GET, "/api/v1/categories", "/api/v1/products")
                                .hasAnyRole("ADMIN", "CASHIER", "WAITER", "KITCHEN")
                        .requestMatchers("/api/v1/categories", "/api/v1/categories/**",
                                "/api/v1/products", "/api/v1/products/**").hasRole("ADMIN")
                        // Mesas: solo el mesero identifica una mesa; el administrador, el mesero y el cajero la
                        // listan; todo lo demás (gestión, QR, PIN) es del administrador.
                        .requestMatchers(HttpMethod.POST, "/api/v1/tables/resolve").hasRole("WAITER")
                        .requestMatchers(HttpMethod.GET, "/api/v1/tables").hasAnyRole("ADMIN", "WAITER", "CASHIER")
                        // Liberar una mesa: administrador y cajero (sin pedidos); force=true es solo del administrador
                        // y lo comprueba el servicio. El mesero nunca libera.
                        .requestMatchers(HttpMethod.POST, "/api/v1/tables/*/release").hasAnyRole("ADMIN", "CASHIER")
                        .requestMatchers("/api/v1/tables", "/api/v1/tables/**").hasRole("ADMIN")
                        // Cuentas: abre el mesero; mesero (solo las suyas), cajero y administrador las consultan.
                        .requestMatchers(HttpMethod.POST, "/api/v1/accounts", "/api/v1/accounts/*/request-close",
                                "/api/v1/accounts/*/reopen", "/api/v1/accounts/*/commands").hasRole("WAITER")
                        .requestMatchers(HttpMethod.GET, "/api/v1/accounts", "/api/v1/accounts/*")
                                .hasAnyRole("ADMIN", "CASHIER", "WAITER")
                        // Cobro y medios de pago: cobra solo el cajero; el cajero y el administrador ven los medios.
                        .requestMatchers(HttpMethod.POST, "/api/v1/accounts/*/payment").hasRole("CASHIER")
                        // El comprobante (con las referencias de cada línea) lo consultan el cajero y el administrador.
                        .requestMatchers(HttpMethod.GET, "/api/v1/accounts/*/payment").hasAnyRole("CASHIER", "ADMIN")
                        // Abonos y cierre de una cuenta ya cubierta: solo el cajero; el administrador los consulta.
                        .requestMatchers(HttpMethod.POST, "/api/v1/accounts/*/payments", "/api/v1/accounts/*/close-settled")
                                .hasRole("CASHIER")
                        .requestMatchers(HttpMethod.GET, "/api/v1/accounts/*/payments", "/api/v1/accounts/*/payments/*")
                                .hasAnyRole("CASHIER", "ADMIN")
                        .requestMatchers(HttpMethod.GET, "/api/v1/payment-methods").hasAnyRole("CASHIER", "ADMIN")
                        // Mi actividad: el cajero consulta solo sus propios cobros (la identidad sale del token).
                        .requestMatchers("/api/v1/cashier", "/api/v1/cashier/**").hasRole("CASHIER")
                        // Perfil del restaurante: el administrador lo lee y lo cambia; el personal solo lee su identidad
                        // para imprimir y el logo (nunca el perfil completo ni el correo). Sin endpoints públicos.
                        .requestMatchers(HttpMethod.GET, "/api/v1/restaurant-profile/identity", "/api/v1/restaurant-profile/logo")
                                .hasAnyRole("ADMIN", "CASHIER", "WAITER", "KITCHEN")
                        .requestMatchers("/api/v1/restaurant-profile", "/api/v1/restaurant-profile/**").hasRole("ADMIN")
                        // Caja y arqueo: los opera solo el administrador (apertura, movimientos, conteo, cierre y consulta
                        // de la caja abierta). El cajero solo cobra.
                        .requestMatchers("/api/v1/cash-sessions", "/api/v1/cash-sessions/**").hasRole("ADMIN")
                        // Correcciones (anular, quitar, reiniciar y su auditoría): solo el administrador.
                        .requestMatchers("/api/v1/corrections", "/api/v1/corrections/**").hasRole("ADMIN")
                        // Informes: solo el administrador.
                        .requestMatchers("/api/v1/reports", "/api/v1/reports/**").hasRole("ADMIN")
                        // Pedidos (supervisión de comandas): solo el administrador.
                        .requestMatchers("/api/v1/orders", "/api/v1/orders/**").hasRole("ADMIN")
                        // Platos y cocina: cocina y mesero cambian el estado de un plato (cada transición tiene su rol);
                        // el tablero es de cocina y del administrador.
                        .requestMatchers(HttpMethod.PATCH, "/api/v1/items/*/status").hasAnyRole("KITCHEN", "WAITER")
                        .requestMatchers(HttpMethod.GET, "/api/v1/kitchen/board").hasAnyRole("KITCHEN", "ADMIN")
                        // Cancelar un plato: el mesero responsable (solo en PENDING) y el administrador.
                        .requestMatchers(HttpMethod.POST, "/api/v1/items/*/cancel").hasAnyRole("WAITER", "ADMIN")
                        // Alertas: el canal es de cualquier usuario autenticado (recibe según su rol); la
                        // recuperación y la recepción son del mesero.
                        .requestMatchers(HttpMethod.GET, "/api/v1/stream").authenticated()
                        .requestMatchers(HttpMethod.GET, "/api/v1/notifications", "/api/v1/waiter/ready-items")
                                .hasRole("WAITER")
                        .requestMatchers(HttpMethod.POST, "/api/v1/notifications/*/received").hasRole("WAITER")
                        // Disponibilidad del menú (sin cantidades): los cuatro perfiles. El inventario es del ADMIN.
                        .requestMatchers(HttpMethod.GET, "/api/v1/menu/availability")
                                .hasAnyRole("ADMIN", "CASHIER", "WAITER", "KITCHEN")
                        .requestMatchers("/api/v1/inventory", "/api/v1/inventory/**").hasRole("ADMIN")
                        // Proveedores y compras: solo el administrador
                        .requestMatchers("/api/v1/suppliers", "/api/v1/suppliers/**", "/api/v1/purchases", "/api/v1/purchases/**")
                        .hasRole("ADMIN")
                        // Costos y margen estimado (solo lectura): solo el administrador
                        .requestMatchers("/api/v1/costing", "/api/v1/costing/**").hasRole("ADMIN")
                        // Grupos de opciones de producto (sabor, marca, tipo): solo el administrador. El mesero las lee
                        // dentro del menú (productos), no de estos endpoints.
                        .requestMatchers("/api/v1/option-groups", "/api/v1/option-groups/**", "/api/v1/option-choices/**")
                        .hasRole("ADMIN")
                        .anyRequest().authenticated())
                .oauth2ResourceServer(oauth -> oauth
                        // Valida firma y vencimiento; el convertidor exige usuario activo y toma el rol de la BD.
                        .jwt(jwt -> jwt.jwtAuthenticationConverter(jwtAuthenticationConverter))
                        .authenticationEntryPoint(problemHandlers)
                        .accessDeniedHandler(problemHandlers))
                .exceptionHandling(ex -> ex
                        .authenticationEntryPoint(problemHandlers)
                        .accessDeniedHandler(problemHandlers));
        return http.build();
    }

    @Bean
    PasswordEncoder passwordEncoder() {
        return new BCryptPasswordEncoder();
    }
}
